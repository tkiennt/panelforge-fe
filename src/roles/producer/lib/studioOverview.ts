import type { ChapterReadinessDto } from '@/services/chapter.service';
import type { SeriesDto, SeriesProgressDto } from '@/services/series.service';
import { isChapterDueSoon, parseScheduleDate } from '@/shared/lib/schedule';
import { workDeadlineBucket } from '@/shared/lib/workDisplay';
import type { TaskGridDto } from '@/types/pipeline';
import type { WorkspaceMemberDto, WorkspaceUsageDto } from '@/services/workspace.service';
import { isReadyForSignOff } from '@/shared/lib/productionPhase';
import { normalizeWorkspaceRole } from '@/types/auth';
import { ROLE_MANIFEST, type AppRoleKey } from '@/roles/roles';
import {
  evaluateChapterPreProductionConditions,
  type ProducerChapterInfo,
} from './chapterProduction';
import { progressStatusOfGridTask } from '@/shared/lib/taskGridSelection';
import type { StageCounts } from '@/shared/ui/dashboard/StageStackBar';
import { buildChapterProductionUrl, buildStudioBoardUrl } from '@/app/routePaths';

export function isMemberPending(m: WorkspaceMemberDto): boolean {
  const statusKey = String(m.status ?? '').toLowerCase();
  return statusKey === '0' || statusKey === 'pending' || m.isEmailConfirmed === false;
}

export type TranslationFn = (
  key: string,
  options?: Record<string, string | number>,
  defaultValue?: string,
) => string;

export function formatWorkspaceRole(role: unknown, t: TranslationFn): string {
  const norm = normalizeWorkspaceRole(role);
  if (!norm) return typeof role === 'string' && role ? role : 'Member';
  const roleKey = `roles.${norm.toLowerCase()}`;
  const fallbackLabel = ROLE_MANIFEST[norm as AppRoleKey]?.label || norm;
  return t(roleKey, undefined, fallbackLabel);
}

export type TodoSeverity = 'bad' | 'warn' | 'todo';
export type TodoKind = 'start-production' | 'lock' | 'handoff' | 'overdue' | 'storage' | 'invite';

export interface StudioTodoItem {
  id: string;
  kind: TodoKind;
  severity: TodoSeverity;
  title: string;
  description: string;
  buttonText: string;
  targetUrl?: string;
  action?: 'resend-invite';
  seriesId?: string;
  chapterId?: string;
  memberId?: string;
  memberEmail?: string;
  /** Không tải được điều kiện tiền sản xuất của chương (start-production). */
  readinessFailed?: boolean;
}

export interface BuildTodosParams {
  workspaceId: string;
  seriesList: SeriesDto[];
  seriesDataMap: Map<
    string,
    {
      chapters: ProducerChapterInfo[];
      readinessMap?: Map<string, ChapterReadinessDto | null>;
      readinessErrorMap?: Map<string, boolean>;
    }
  >;
  totalOverdueAssignments: number;
  hasOverdueError?: boolean;
  workspaceUsage: WorkspaceUsageDto | null;
  members: WorkspaceMemberDto[];
  t: TranslationFn;
}

/** Số việc cùng loại tối đa hiện riêng từng dòng. */
const MAX_SAME_TODO = 3;

export function buildStudioTodos(params: BuildTodosParams): StudioTodoItem[] {
  const {
    workspaceId,
    seriesList,
    seriesDataMap,
    totalOverdueAssignments,
    hasOverdueError = false,
    workspaceUsage,
    members,
    t,
  } = params;

  const todos: StudioTodoItem[] = [];

  // 1. Chapters-based todos: lock, handoff, start-production
  for (const s of seriesList) {
    const sData = seriesDataMap.get(s.id);
    if (!sData) continue;
    const seriesFrom = todos.length;

    for (const c of sData.chapters) {
      // 1a. start-production: chương Tiền SX
      if (c.phase === 'preProduction') {
        const isReadinessError = sData.readinessErrorMap?.get(c.chapter.id) === true;
        let desc = `${s.title} · Ch.${c.chapter.chapterNumber}`;

        if (isReadinessError) {
          desc += ` — ${t('producerStudioOverview.todos.readinessError', undefined, 'Chưa tải được điều kiện')}`;
        } else {
          const readiness = sData.readinessMap?.get(c.chapter.id);
          if (readiness) {
            const { conditions } = evaluateChapterPreProductionConditions(c.chapter, readiness, t);
            const failedMandatory = conditions.filter((x) => !x.passed && x.mandatory);
            if (failedMandatory.length > 0) {
              const condNames = failedMandatory.map((x) => x.name).join(', ');
              desc += ` — ${condNames}`;
            } else {
              desc += ` — ${t('producerStudioOverview.todos.readyToStartProduction', undefined, 'Sẵn sàng bắt đầu sản xuất')}`;
            }
          } else {
            // Đang tải điều kiện thì không được ghi như đã đủ
            desc += ' — …';
          }
        }

        todos.push({
          id: `start-production-${c.chapter.id}`,
          kind: 'start-production',
          severity: 'warn',
          title: t(
            'producerStudioOverview.todos.startProductionTitle',
            undefined,
            'Quyết định bắt đầu sản xuất',
          ),
          description: desc,
          buttonText: t(
            'producerStudioOverview.todos.startProductionBtn',
            undefined,
            'Xem tiền sản xuất',
          ),
          targetUrl: buildChapterProductionUrl(workspaceId, s.id, {
            chapterId: c.chapter.id,
            tab: 'pre',
          }),
          seriesId: s.id,
          readinessFailed: isReadinessError,
          chapterId: c.chapter.id,
        });
      }

      // 1b. lock: chương Hậu kỳ chưa chốt, theo đúng điều kiện isReadyForSignOff mà P06 đang dùng
      if (
        c.phase === 'postProduction' &&
        !c.locked &&
        c.reviewStats &&
        isReadyForSignOff(c.reviewStats)
      ) {
        const desc = `${s.title} · Ch.${c.chapter.chapterNumber}`;

        todos.push({
          id: `lock-${c.chapter.id}`,
          kind: 'lock',
          severity: 'warn',
          title: t('producerStudioOverview.todos.lockTitle', undefined, 'Chốt chương'),
          description: desc,
          buttonText: t('producerStudioOverview.todos.lockBtn', undefined, 'Mở hậu kỳ'),
          targetUrl: buildChapterProductionUrl(workspaceId, s.id, {
            chapterId: c.chapter.id,
            tab: 'postproduction',
          }),
          seriesId: s.id,
          chapterId: c.chapter.id,
        });
      }

      // 1c. handoff: chương đã chốt và chưa bàn giao.
      // Chương đã bàn giao hoặc đã hẹn giờ không tạo việc này.
      const isAlreadyHandedOffOrScheduled =
        c.chapter.isHandedOff ||
        c.chapter.status === 'HandedOffAndPublished' ||
        Boolean(c.chapter.publishedAt);

      if (c.phase === 'postProduction' && c.locked && !isAlreadyHandedOffOrScheduled) {
        todos.push({
          id: `handoff-${c.chapter.id}`,
          kind: 'handoff',
          severity: 'warn',
          title: t('producerStudioOverview.todos.handoffTitle', undefined, 'Bàn giao Publisher'),
          description: `${s.title} · Ch.${c.chapter.chapterNumber}`,
          buttonText: t('producerStudioOverview.todos.handoffBtn', undefined, 'Mở hậu kỳ'),
          targetUrl: buildChapterProductionUrl(workspaceId, s.id, {
            chapterId: c.chapter.id,
            tab: 'postproduction',
          }),
          seriesId: s.id,
          chapterId: c.chapter.id,
        });
      }
    }

    // Trần chữ (DESIGN_RULES §9.10): quá 3 chương cùng chờ thì gom một việc, cột chương sẽ liệt kê.
    // Chương lỗi tải điều kiện giữ riêng vì có nút thử lại.
    const waiting = todos
      .slice(seriesFrom)
      .filter((x) => x.kind === 'start-production' && !x.readinessFailed);
    if (waiting.length > MAX_SAME_TODO) {
      const first = waiting[0];
      const rest = new Set(waiting.slice(1));
      todos.splice(
        0,
        todos.length,
        ...todos
          .filter((x) => !rest.has(x))
          .map((x) =>
            x === first
              ? {
                  ...x,
                  id: `start-production-group-${s.id}`,
                  title: t(
                    'producerStudioOverview.todos.startProductionGroup',
                    { count: waiting.length },
                    `${waiting.length} chương chờ bắt đầu sản xuất`,
                  ),
                  description: s.title,
                }
              : x,
          ),
      );
    }
  }

  // 2. overdue: tổng overdueAssignments của các chương, nếu lớn hơn 0
  if (totalOverdueAssignments > 0) {
    const overdueTitle = hasOverdueError
      ? t('producerStudioOverview.todos.overdueTitleIncomplete', undefined, 'Có việc trễ hạn')
      : t(
          'producerStudioOverview.todos.overdueTitle',
          { count: totalOverdueAssignments },
          `${totalOverdueAssignments} việc trễ hạn`,
        );

    todos.push({
      id: 'overdue-assignments',
      kind: 'overdue',
      severity: 'bad',
      title: overdueTitle,
      description: t(
        'producerStudioOverview.todos.overdueDesc',
        undefined,
        'Có công đoạn trễ hạn hoàn thành',
      ),
      buttonText: t('producerStudioOverview.todos.overdueBtn', undefined, 'Xem nhân sự'),
      targetUrl: buildStudioBoardUrl(workspaceId, { flags: 'overdue' }),
    });
  }

  // 3. storage: từ getWorkspaceUsage khi đã dùng từ 80%, chỉ khi DTO có cả số đã dùng và hạn mức
  if (
    workspaceUsage?.storage &&
    !workspaceUsage.storage.isUnlimited &&
    workspaceUsage.storage.quota > 0
  ) {
    const usedBytes = workspaceUsage.storage.used;
    const quotaBytes = workspaceUsage.storage.quota;
    const ratio = usedBytes / quotaBytes;

    // Ngưỡng dung lượng so trên tỉ lệ chưa làm tròn: 79,6% không phải cảnh báo (ratio >= 0.8)
    if (ratio >= 0.8) {
      const pct = Math.round(ratio * 100);
      const usedGb = (usedBytes / (1024 * 1024 * 1024)).toFixed(1);
      const quotaGb = (quotaBytes / (1024 * 1024 * 1024)).toFixed(1);

      todos.push({
        id: 'storage-warning',
        kind: 'storage',
        severity: 'warn',
        title: t('producerStudioOverview.todos.storageTitle', undefined, 'Studio sắp đầy lưu trữ'),
        description: t(
          'producerStudioOverview.todos.storageDesc',
          { used: usedGb, quota: quotaGb, percent: pct },
          `Đã dùng ${usedGb}/${quotaGb} GB (${pct}%)`,
        ),
        buttonText: '',
      });
    }
  }

  // 4. invite: thành viên đang chờ theo đúng điều kiện isPending
  for (const m of members) {
    if (isMemberPending(m)) {
      const name = m.fullName || m.email.split('@')[0];
      const roleStr = formatWorkspaceRole(m.role, t);
      const desc = `${name} (${roleStr})`;

      todos.push({
        id: `invite-${m.userId || m.email}`,
        kind: 'invite',
        severity: 'todo',
        title: t('producerStudioOverview.todos.inviteTitle', undefined, 'Lời mời chưa nhận'),
        description: desc,
        buttonText: m.userId
          ? t('producerStudioOverview.todos.inviteBtn', undefined, 'Gửi lại')
          : '',
        action: m.userId ? 'resend-invite' : undefined,
        memberId: m.userId,
        memberEmail: m.email,
      });
    }
  }

  // bad (quá hạn) -> warn (chờ Producer quyết định) -> todo (thông tin)
  const severityWeight: Record<TodoSeverity, number> = {
    bad: 1,
    warn: 2,
    todo: 3,
  };

  return todos.sort((a, b) => severityWeight[a.severity] - severityWeight[b.severity]);
}

export interface SeriesDataStatus {
  seriesId: string;
  hasError: boolean;
  isPending?: boolean;
  hasIncompleteData?: boolean;
  chapters?: ProducerChapterInfo[];
  openCrCount?: number | null;
}

export interface StudioTotals {
  inProgressCount: number | null;
  preProductionCount: number | null;
  productionCount: number | null;
  postProductionCount: number | null;
  openCrCount: number | null;
  missingSeriesCount: number;
}

export interface AttentionKpis {
  overdueTasks: number;
  overdueCr: number;
  waitingReview: number;
  dueSoon: number;
  noDue: number;
  /** Việc chưa duyệt, mẫu số cho thanh trễ hạn và chờ duyệt. */
  openTasks: number;
  /** Chương chưa xuất bản, mẫu số cho thanh sắp đến hạn. */
  activeChapters: number;
}

interface StudioSeriesRiskSource {
  seriesId: string;
  title: string;
  chapters?: readonly ProducerChapterInfo[];
  progress?: SeriesProgressDto;
}

/** Việc và chương quá hạn lên trước các chương còn tối đa 7 ngày. */
export function buildStudioSeriesRisks(sources: readonly StudioSeriesRiskSource[], now: Date) {
  const stillOpen = (status?: string | null) =>
    status !== 'Archived' && status !== 'HandedOffAndPublished';

  return sources
    .flatMap(({ seriesId, title, chapters, progress }) => {
      const deadlines = new Map(
        (progress?.chapters ?? [])
          .filter((chapter) => stillOpen(chapter.status))
          .map((chapter) => [chapter.chapterId, chapter.targetReleaseDate]),
      );
      for (const info of chapters ?? []) {
        const { chapter, targetReleaseDate } = info;
        if (!stillOpen(chapter.status)) deadlines.delete(chapter.id);
        else
          deadlines.set(
            chapter.id,
            targetReleaseDate ?? chapter.targetReleaseDate ?? deadlines.get(chapter.id) ?? null,
          );
      }

      let overdueTasks = 0;
      let overdueChanges = 0;
      for (const chapter of progress?.chapters ?? []) {
        if (!deadlines.has(chapter.chapterId)) continue;
        overdueTasks += chapter.overdueAssignments ?? 0;
        overdueChanges += chapter.overdueChangeRequests ?? 0;
      }

      let overdueChapters = 0;
      let dueSoon = 0;
      let earliest = Number.POSITIVE_INFINITY;
      for (const value of deadlines.values()) {
        const bucket = workDeadlineBucket(value, now);
        if (bucket === 'overdue') overdueChapters++;
        else if (bucket === 'soon') dueSoon++;
        else continue;
        earliest = Math.min(earliest, new Date(value!).getTime());
      }
      const overdueCount = overdueTasks + overdueChanges + overdueChapters;
      return overdueCount || dueSoon
        ? [
            {
              seriesId,
              title,
              overdueTasks,
              overdueChanges,
              overdueChapters,
              dueSoon,
              overdueCount,
              earliest,
            },
          ]
        : [];
    })
    .sort(
      (a, b) =>
        Number(b.overdueCount > 0) - Number(a.overdueCount > 0) ||
        a.earliest - b.earliest ||
        b.overdueCount - a.overdueCount ||
        b.dueSoon - a.dueSoon,
    );
}

/**
 * Các số cần Producer ra quyết định: việc trễ hạn, việc chờ duyệt, chương sắp đến hạn (≤ 7 ngày)
 * và chương chưa đặt hạn. Chương đã phát hành không tính.
 */
export function computeAttentionKpis(
  progress: (SeriesProgressDto | undefined)[],
  chapters: ProducerChapterInfo[],
  now: Date = new Date(),
): AttentionKpis {
  const kpis: AttentionKpis = {
    overdueTasks: 0,
    overdueCr: 0,
    waitingReview: 0,
    dueSoon: 0,
    noDue: 0,
    openTasks: 0,
    activeChapters: 0,
  };
  for (const p of progress) {
    for (const ch of p?.chapters ?? []) {
      kpis.overdueTasks += ch.overdueAssignments ?? 0;
      kpis.overdueCr += ch.overdueChangeRequests ?? 0;
    }
    for (const w of p?.workload ?? []) {
      kpis.waitingReview += w.waitingReview ?? 0;
      // Open = mọi việc chưa duyệt (BE GetSeriesProgress), gồm cả việc trễ và chờ duyệt.
      kpis.openTasks += w.open ?? 0;
    }
  }
  for (const c of chapters) {
    if (c.phase === 'published') continue;
    kpis.activeChapters++;
    const due = parseScheduleDate(c.targetReleaseDate ?? c.chapter.targetReleaseDate);
    if (!due) kpis.noDue++;
    else if (isChapterDueSoon(due, now)) kpis.dueSoon++;
  }
  return kpis;
}

export function calculateStudioTotals(seriesDataList: SeriesDataStatus[]): StudioTotals {
  let missingSeriesCount = 0;
  for (const s of seriesDataList) {
    // Series đang tải không được tính là "thiếu dữ liệu"
    if (s.isPending) continue;
    if (s.hasError || s.hasIncompleteData || !s.chapters) {
      missingSeriesCount++;
    }
  }

  if (missingSeriesCount > 0) {
    return {
      inProgressCount: null,
      preProductionCount: null,
      productionCount: null,
      postProductionCount: null,
      openCrCount: null,
      missingSeriesCount,
    };
  }

  let pre = 0;
  let prod = 0;
  let post = 0;
  let cr: number | null = 0;

  for (const s of seriesDataList) {
    if (s.chapters) {
      for (const c of s.chapters) {
        if (c.phase === 'preProduction') pre++;
        else if (c.phase === 'production') prod++;
        else if (c.phase === 'postProduction') post++;
      }
    }
    if (s.openCrCount == null) {
      cr = null;
    } else if (cr != null) {
      cr += s.openCrCount;
    }
  }

  return {
    inProgressCount: pre + prod + post,
    preProductionCount: pre,
    productionCount: prod,
    postProductionCount: post,
    openCrCount: cr,
    missingSeriesCount: 0,
  };
}

export function countTaskGridStages(grid: Partial<TaskGridDto> | null | undefined): StageCounts {
  if (!grid || !grid.tasks) {
    return {};
  }

  const enabledStageIds = grid.stages
    ? new Set(grid.stages.filter((s) => s.isEnabled).map((s) => s.id))
    : null;

  let done = 0;
  let review = 0;
  let doing = 0;
  let fix = 0;
  let todo = 0;

  for (const t of grid.tasks) {
    if (enabledStageIds && !enabledStageIds.has(t.pipelineStageId)) {
      continue;
    }
    if (t.status === 'Cancelled') {
      continue;
    }
    const st = progressStatusOfGridTask(t);
    if (st === 'done') done++;
    else if (st === 'review') review++;
    else if (st === 'doing') doing++;
    else if (st === 'fix') fix++;
    else todo++;
  }

  return { done, review, doing, fix, todo };
}

export function sumStageCounts(counts: StageCounts[]): StageCounts {
  const total: StageCounts = {};
  for (const c of counts) {
    for (const key of Object.keys(c) as (keyof StageCounts)[]) {
      total[key] = (total[key] ?? 0) + (c[key] ?? 0);
    }
  }
  return total;
}

export interface ProductionChapterFixInfo {
  seriesId: string;
  seriesTitle: string;
  chapterNumber: number;
  fixCount: number;
}

export function findSingleHighestFixChapter(
  chapters: ProductionChapterFixInfo[],
  allGridsLoaded: boolean,
): ProductionChapterFixInfo | null {
  if (!allGridsLoaded || chapters.length === 0) return null;

  let maxFix = 0;
  for (const ch of chapters) {
    if (ch.fixCount > maxFix) {
      maxFix = ch.fixCount;
    }
  }

  if (maxFix <= 0) return null;

  const topChapters = chapters.filter((ch) => ch.fixCount === maxFix);
  if (topChapters.length !== 1) return null;

  return topChapters[0];
}
