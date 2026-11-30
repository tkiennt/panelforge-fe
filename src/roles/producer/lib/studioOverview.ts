import type { ChapterDto, ChapterReadinessDto } from '@/services/chapter.service';
import type { SeriesDto } from '@/services/series.service';
import type { TaskGridDto } from '@/types/pipeline';
import type { WorkspaceMemberDto, WorkspaceUsageDto } from '@/services/workspace.service';
import { isReadyForSignOff } from '@/shared/lib/productionPhase';
import {
  evaluateChapterPreProductionConditions,
  mapGridTaskStatus,
  type ProducerChapterInfo,
} from './chapterProduction';
import type { StageCounts } from '@/shared/ui/dashboard/StageStackBar';

export function isMemberPending(m: WorkspaceMemberDto): boolean {
  const statusKey = String(m.status ?? '').toLowerCase();
  return statusKey === '0' || statusKey === 'pending' || m.isEmailConfirmed === false;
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
  targetTab?: string;
  targetUrl?: string;
  action?: 'resend-invite' | 'switch-tab';
  seriesId?: string;
  chapterId?: string;
  memberId?: string;
  memberEmail?: string;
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
  workspaceUsage: WorkspaceUsageDto | null;
  members: WorkspaceMemberDto[];
  t: (key: string, options?: any, defaultValue?: string) => string;
}

export function buildStudioTodos(params: BuildTodosParams): StudioTodoItem[] {
  const {
    workspaceId,
    seriesList,
    seriesDataMap,
    totalOverdueAssignments,
    workspaceUsage,
    members,
    t,
  } = params;

  const todos: StudioTodoItem[] = [];

  // 1. Chapters-based todos: lock, handoff, start-production
  for (const s of seriesList) {
    const sData = seriesDataMap.get(s.id);
    if (!sData) continue;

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
            const failedConditions = conditions.filter((x) => !x.passed);
            if (failedConditions.length > 0) {
              const condNames = failedConditions.map((x) => x.name).join(', ');
              desc += ` — ${condNames}`;
            }
          }
        }

        todos.push({
          id: `start-production-${c.chapter.id}`,
          kind: 'start-production',
          severity: 'bad',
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
          targetUrl: `/workspaces/${workspaceId}/series/${s.id}/production?chapter=${c.chapter.id}&tab=pre`,
          seriesId: s.id,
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
        let desc = `${s.title} · Ch.${c.chapter.chapterNumber}`;
        if (c.reviewStats.approved != null && c.pageCount > 0) {
          desc += ` — ${c.reviewStats.approved}/${c.pageCount} trang đã duyệt`;
        }

        todos.push({
          id: `lock-${c.chapter.id}`,
          kind: 'lock',
          severity: 'warn',
          title: t('producerStudioOverview.todos.lockTitle', undefined, 'Chốt chương'),
          description: desc,
          buttonText: t('producerStudioOverview.todos.lockBtn', undefined, 'Mở hậu kỳ'),
          targetUrl: `/workspaces/${workspaceId}/series/${s.id}/production?chapter=${c.chapter.id}&tab=postproduction`,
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
          targetUrl: `/workspaces/${workspaceId}/series/${s.id}/production?chapter=${c.chapter.id}&tab=postproduction`,
          seriesId: s.id,
          chapterId: c.chapter.id,
        });
      }
    }
  }

  // 2. overdue: tổng overdueAssignments của các chương, nếu lớn hơn 0
  if (totalOverdueAssignments > 0) {
    todos.push({
      id: 'overdue-assignments',
      kind: 'overdue',
      severity: 'warn',
      title: t(
        'producerStudioOverview.todos.overdueTitle',
        { count: totalOverdueAssignments },
        `${totalOverdueAssignments} việc trễ hạn`,
      ),
      description: t(
        'producerStudioOverview.todos.overdueDesc',
        undefined,
        'Có công đoạn trễ hạn hoàn thành',
      ),
      buttonText: t('producerStudioOverview.todos.overdueBtn', undefined, 'Xem nhân sự'),
      action: 'switch-tab',
      targetTab: 'members',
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
    const pct = Math.round((usedBytes / quotaBytes) * 100);

    if (pct >= 80) {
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
      const roleStr = typeof m.role === 'string' ? m.role : 'Member';
      let desc = `${name} (${roleStr})`;

      const inviteDateStr = (m as any).invitedAt;
      if (inviteDateStr) {
        const inviteDate = new Date(inviteDateStr);
        if (!isNaN(inviteDate.getTime())) {
          const now = new Date();
          const diffMs = now.getTime() - inviteDate.getTime();
          const diffDays = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
          desc += ` · ${t('producerStudioOverview.todos.inviteDaysAgo', { days: diffDays }, `gửi ${diffDays} ngày trước`)}`;
        }
      }

      todos.push({
        id: `invite-${m.userId || m.email}`,
        kind: 'invite',
        severity: 'todo',
        title: t('producerStudioOverview.todos.inviteTitle', undefined, 'Lời mời chưa nhận'),
        description: desc,
        buttonText: t('producerStudioOverview.todos.inviteBtn', undefined, 'Gửi lại'),
        action: 'resend-invite',
        memberId: m.userId,
        memberEmail: m.email,
      });
    }
  }

  // Sort: bad -> warn -> todo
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

export function calculateStudioTotals(seriesDataList: SeriesDataStatus[]): StudioTotals {
  let missingSeriesCount = 0;
  for (const s of seriesDataList) {
    if (s.hasError || !s.chapters) {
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
  let cr = 0;

  for (const s of seriesDataList) {
    if (s.chapters) {
      for (const c of s.chapters) {
        if (c.phase === 'preProduction') pre++;
        else if (c.phase === 'production') prod++;
        else if (c.phase === 'postProduction') post++;
      }
    }
    if (s.openCrCount != null) {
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

  let done = 0;
  let review = 0;
  let doing = 0;
  let fix = 0;
  let todo = 0;

  for (const t of grid.tasks) {
    const st = mapGridTaskStatus(t.status);
    if (st === 'done') done++;
    else if (st === 'review') review++;
    else if (st === 'doing') doing++;
    else if (st === 'fix') fix++;
    else todo++;
  }

  return { done, review, doing, fix, todo };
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
