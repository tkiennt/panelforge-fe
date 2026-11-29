import type {
  AssignmentDto,
  ChangeRequestDto,
  ChapterReviewStatsDto,
  StageTaskDto,
  StageTaskLotDto,
  StageTaskSubmissionDto,
  SubmissionDto,
  TaskGridDto,
  TaskGridReviewItemDto,
} from '@/types';
import { parseStageTaskCanvasVersions, parseStageTaskPanelLayout } from '@/types/pipeline';
import type { ChapterDto } from '@/services/chapter.service';
import type { PipelineStageDto } from '@/services/pipeline.service';

export type ScrollReviewMode = 'pencil' | 'final';

export interface ScrollStageInfo {
  id: string;
  name: string;
  slug: string;
  stageOrder: number;
  allowedRole?: string | null;
  track?: string | null;
  isApprovalGate?: boolean;
  isEnabled?: boolean;
}

export interface ChapterStagePendingCount {
  stageId: string;
  stageName: string;
  stageOrder: number;
  count: number;
}

export interface ChapterReviewGroup {
  chapterId: string;
  chapterNumber: number;
  chapterTitle: string | null;
  chapterStatus: string | null;
  pendingCount: number;
  underReviewCount: number;
  submittedCount: number;
  stageCounts: ChapterStagePendingCount[];
  oldestSubmittedAt: string | null;
  oldestStageName: string | null;
  oldestPageNumber: number | null;
}

export type ScrollPageVisualState = 'pending' | 'approved' | 'rework' | 'not_submitted';

export interface StageChapterCardSummary {
  chapterId: string;
  chapterNumber: number;
  chapterTitle: string | null;
  chapterStatus: string | null;
  pendingCount: number;
  approvedCount: number;
  reworkCount: number;
  totalPages: number;
  oldestSubmittedAt: string | null;
  oldestPageNumber: number | null;
}

export interface GatePendingSummary {
  stageId: string;
  stageName: string;
  pendingCount: number;
  approvedCount: number;
  reworkCount: number;
  totalPages: number;
}

export interface UnifiedChapterCardSummary {
  chapterId: string;
  chapterNumber: number;
  chapterTitle: string | null;
  chapterStatus: string | null;
  gateSummaries: GatePendingSummary[];
  totalPendingCount: number;
  totalReworkCount: number;
  completedPages: number;
  totalPages: number;
  oldestSubmittedAt: string | null;
  oldestStageName: string | null;
  oldestPageNumber: number | null;
  defaultStageId: string | null;
  defaultStageName: string | null;
  resolvedChangeRequests: number;
  openFindings: number;
}

const PENCIL_PATTERN = /pencil|sketch|rough|thumbnail|phac|phác/i;
const LETTER_PATTERN = /letter|chữ|thoại|balloon/i;
const SCRIPT_PATTERN = /^script$|kịch bản/i;
const CHAPTER_REVIEW_PATTERN = /^review$/i;

export function isLetteringStage(
  stage?: Pick<ScrollStageInfo, 'name' | 'slug' | 'allowedRole' | 'track'> | null,
): boolean {
  if (!stage) return false;
  if (stage.track === 'B') return true;
  if (String(stage.allowedRole ?? '').toLowerCase() === 'letterer') return true;
  return LETTER_PATTERN.test(stage.slug) || LETTER_PATTERN.test(stage.name);
}

export function isPencilStage(
  stage?: Pick<ScrollStageInfo, 'name' | 'slug' | 'allowedRole' | 'track'> | null,
): boolean {
  if (!stage || isLetteringStage(stage)) return false;
  return PENCIL_PATTERN.test(stage.slug) || PENCIL_PATTERN.test(stage.name);
}

/**
 * TASK-387: Lấy danh sách tab cổng duyệt động từ pipeline của Series (hoặc task-grid).
 * Chỉ lấy các công đoạn cấp trang đang bật có `isApprovalGate === true` (không ghi cứng tên).
 * Series mặc định sau BE 4fe4def7 tự ra đúng 2 tab: Pencil và Letter.
 */
export function resolveApprovalGateStages(
  pipelineStages: PipelineStageDto[],
  grids: Array<TaskGridDto | null | undefined> = [],
): ScrollStageInfo[] {
  const pipeById = new Map(pipelineStages.map((s) => [s.id, s]));
  const firstGrid = grids.find((g) => g && (g.stages?.length ?? 0) > 0) ?? null;

  const isNonPageStage = (slug: string, name: string, isTerminal?: boolean) =>
    Boolean(isTerminal) ||
    SCRIPT_PATTERN.test(slug) ||
    SCRIPT_PATTERN.test(name) ||
    CHAPTER_REVIEW_PATTERN.test(slug) ||
    CHAPTER_REVIEW_PATTERN.test(name);

  const raw: ScrollStageInfo[] =
    pipelineStages.length > 0
      ? pipelineStages
          .filter(
            (s) => s.isEnabled !== false && !isNonPageStage(s.slug ?? '', s.name, s.isTerminal),
          )
          .map((s) => ({
            id: s.id,
            name: s.name,
            slug: s.slug ?? s.name.toLowerCase(),
            stageOrder: s.stageOrder,
            allowedRole: s.allowedRole ?? null,
            track: s.track ?? null,
            isApprovalGate: Boolean(s.isApprovalGate),
            isEnabled: s.isEnabled,
          }))
      : (firstGrid?.stages ?? [])
          .filter((s) => {
            const base = pipeById.get(s.id);
            const slug = base?.slug ?? s.name.toLowerCase();
            return s.isEnabled !== false && !isNonPageStage(slug, s.name, base?.isTerminal);
          })
          .map((s) => {
            const base = pipeById.get(s.id);
            return {
              id: s.id,
              name: s.name,
              slug: base?.slug ?? s.name.toLowerCase(),
              stageOrder: s.stageOrder,
              allowedRole: s.allowedRole ?? base?.allowedRole ?? null,
              track: base?.track ?? null,
              isApprovalGate: Boolean(s.isApprovalGate),
              isEnabled: s.isEnabled,
            };
          });

  const sorted = [...raw].sort((a, b) => a.stageOrder - b.stageOrder);
  const gates = sorted.filter((s) => s.isApprovalGate);
  return gates.length > 0 ? gates : sorted;
}

/** Phân loại trạng thái hiển thị của 1 trang ở công đoạn đang xem (TASK-387 mục 4–6). */
export function classifyScrollPageState(task: StageTaskDto | null): ScrollPageVisualState {
  if (!task) return 'not_submitted';
  const st = String(task.status);
  if (st === 'Submitted' || st === 'UnderReview') return 'pending';
  if (st === 'Approved') return 'approved';
  if (st === 'ReworkRequired') return 'rework';
  return 'not_submitted';
}

/**
 * Gom danh sách thẻ chương cho 1 tab cổng duyệt cụ thể (TASK-387 mục 2):
 * số trang chờ duyệt ở công đoạn của tab, số trang đã duyệt / tổng, bài chờ lâu nhất.
 */
export function buildStageChapterCards(
  chapters: ChapterDto[],
  gridsByChapter: Map<string, TaskGridDto>,
  queueItems: TaskGridReviewItemDto[],
  stageId: string,
): StageChapterCardSummary[] {
  const chapterById = new Map(chapters.map((c) => [c.id, c]));
  const stageQueueByChapter = new Map<string, TaskGridReviewItemDto[]>();

  for (const item of queueItems) {
    if (item.pipelineStageId !== stageId) continue;
    const list = stageQueueByChapter.get(item.chapterId) ?? [];
    list.push(item);
    stageQueueByChapter.set(item.chapterId, list);
  }

  const allChapterIds = new Set<string>([
    ...chapters.map((c) => c.id),
    ...gridsByChapter.keys(),
    ...stageQueueByChapter.keys(),
  ]);

  const cards: StageChapterCardSummary[] = [];

  for (const chapterId of allChapterIds) {
    const ch = chapterById.get(chapterId);
    const grid = gridsByChapter.get(chapterId);
    const qItems = stageQueueByChapter.get(chapterId) ?? [];

    const stageTasks = (grid?.tasks ?? []).filter(
      (tk) => tk.pageId && tk.pipelineStageId === stageId && tk.status !== 'Cancelled',
    );

    let pendingCount = 0;
    let approvedCount = 0;
    let reworkCount = 0;
    const totalPages = stageTasks.length > 0 ? stageTasks.length : (grid?.pages?.length ?? 0);

    if (stageTasks.length > 0) {
      for (const tk of stageTasks) {
        const st = String(tk.status);
        if (st === 'Submitted' || st === 'UnderReview') pendingCount += 1;
        else if (st === 'Approved') approvedCount += 1;
        else if (st === 'ReworkRequired') reworkCount += 1;
      }
    } else {
      pendingCount = qItems.length;
    }

    let oldestTime = Number.POSITIVE_INFINITY;
    let oldestSubmittedAt: string | null = null;
    let oldestPageNumber: number | null = null;

    for (const item of qItems) {
      if (!item.submittedAt) continue;
      const ts = new Date(item.submittedAt).getTime();
      if (!Number.isNaN(ts) && ts < oldestTime) {
        oldestTime = ts;
        oldestSubmittedAt = item.submittedAt;
        oldestPageNumber = item.pageNumber ?? null;
      }
    }

    cards.push({
      chapterId,
      chapterNumber: ch?.chapterNumber ?? qItems[0]?.chapterNumber ?? 0,
      chapterTitle: ch?.title ?? qItems[0]?.chapterTitle ?? null,
      chapterStatus: ch?.status ? String(ch.status) : null,
      pendingCount,
      approvedCount,
      reworkCount,
      totalPages,
      oldestSubmittedAt,
      oldestPageNumber,
    });
  }

  return cards.sort((a, b) => {
    if (a.pendingCount > 0 && b.pendingCount === 0) return -1;
    if (a.pendingCount === 0 && b.pendingCount > 0) return 1;
    if (a.pendingCount > 0 && b.pendingCount > 0) {
      const ta = a.oldestSubmittedAt
        ? new Date(a.oldestSubmittedAt).getTime()
        : Number.POSITIVE_INFINITY;
      const tb = b.oldestSubmittedAt
        ? new Date(b.oldestSubmittedAt).getTime()
        : Number.POSITIVE_INFINITY;
      if (ta !== tb) return ta - tb;
    }
    return a.chapterNumber - b.chapterNumber;
  });
}

/**
 * TASK-390 (A.3): Chọn công đoạn mặc định khi Editor bấm một thẻ chương trên Bàn duyệt.
 * Ưu tiên cổng duyệt sớm nhất (stageOrder nhỏ nhất) đang có bài chờ; không có bài chờ nào thì mở cổng cuối.
 */
export function pickDefaultChapterGateStage(
  gateStages: ScrollStageInfo[],
  pendingByStageId: ReadonlyMap<string, number>,
): ScrollStageInfo | null {
  if (gateStages.length === 0) return null;
  const sorted = [...gateStages].sort((a, b) => a.stageOrder - b.stageOrder);
  const earliestWithPending = sorted.find((s) => (pendingByStageId.get(s.id) ?? 0) > 0);
  return earliestWithPending ?? sorted[sorted.length - 1];
}

/**
 * TASK-390 (A.3): Gom thẻ chương hợp nhất cho Bàn duyệt (không chia tab Pencil/Letter).
 * Mỗi thẻ mang số chờ từng cổng duyệt động, tiến độ đã xong x/y trang (theo cổng cuối),
 * bài chờ lâu nhất, và công đoạn mặc định khi mở màn cuộn dọc.
 */
export function buildUnifiedChapterCards(
  chapters: ChapterDto[],
  gridsByChapter: Map<string, TaskGridDto>,
  queueItems: TaskGridReviewItemDto[],
  gateStages: ScrollStageInfo[],
  statsChapters: ChapterReviewStatsDto[] = [],
): UnifiedChapterCardSummary[] {
  const sortedGates = [...gateStages].sort((a, b) => a.stageOrder - b.stageOrder);
  const gateIds = new Set(sortedGates.map((g) => g.id));
  const chapterById = new Map(chapters.map((c) => [c.id, c]));
  const statsByChapter = new Map(statsChapters.map((s) => [s.chapterId, s]));
  const gateQueueByChapter = new Map<string, TaskGridReviewItemDto[]>();

  for (const item of queueItems) {
    if (gateIds.size > 0 && !gateIds.has(item.pipelineStageId)) continue;
    const list = gateQueueByChapter.get(item.chapterId) ?? [];
    list.push(item);
    gateQueueByChapter.set(item.chapterId, list);
  }

  const allChapterIds = new Set<string>([
    ...chapters.map((c) => c.id),
    ...gridsByChapter.keys(),
    ...gateQueueByChapter.keys(),
  ]);

  const cards: UnifiedChapterCardSummary[] = [];

  for (const chapterId of allChapterIds) {
    const ch = chapterById.get(chapterId);
    const grid = gridsByChapter.get(chapterId);
    const qItems = gateQueueByChapter.get(chapterId) ?? [];
    const statsRow = statsByChapter.get(chapterId);

    const pendingByStage = new Map<string, number>();
    const gateSummaries: GatePendingSummary[] = sortedGates.map((gate) => {
      const stageTasks = (grid?.tasks ?? []).filter(
        (tk) => tk.pageId && tk.pipelineStageId === gate.id && tk.status !== 'Cancelled',
      );
      let pendingCount = 0;
      let approvedCount = 0;
      let reworkCount = 0;
      const totalPages = stageTasks.length > 0 ? stageTasks.length : (grid?.pages?.length ?? 0);

      if (stageTasks.length > 0) {
        for (const tk of stageTasks) {
          const st = String(tk.status);
          if (st === 'Submitted' || st === 'UnderReview') pendingCount += 1;
          else if (st === 'Approved') approvedCount += 1;
          else if (st === 'ReworkRequired') reworkCount += 1;
        }
      } else {
        pendingCount = qItems.filter((item) => item.pipelineStageId === gate.id).length;
      }

      pendingByStage.set(gate.id, pendingCount);
      return {
        stageId: gate.id,
        stageName: gate.name,
        pendingCount,
        approvedCount,
        reworkCount,
        totalPages,
      };
    });

    const totalPendingCount = gateSummaries.reduce((sum, g) => sum + g.pendingCount, 0);
    const totalReworkCount = gateSummaries.reduce((sum, g) => sum + g.reworkCount, 0);

    const finalGateSummary = gateSummaries[gateSummaries.length - 1] ?? null;
    const totalPages =
      grid?.pages?.length ??
      Math.max(ch?.pagesCount ?? 0, ...gateSummaries.map((g) => g.totalPages));
    const completedPages = finalGateSummary?.approvedCount ?? 0;

    let oldestTime = Number.POSITIVE_INFINITY;
    let oldestSubmittedAt: string | null = null;
    let oldestStageName: string | null = null;
    let oldestPageNumber: number | null = null;

    for (const item of qItems) {
      if (!item.submittedAt) continue;
      const ts = new Date(item.submittedAt).getTime();
      if (!Number.isNaN(ts) && ts < oldestTime) {
        oldestTime = ts;
        oldestSubmittedAt = item.submittedAt;
        oldestStageName = item.stageName;
        oldestPageNumber = item.pageNumber ?? null;
      }
    }

    const defaultStage = pickDefaultChapterGateStage(sortedGates, pendingByStage);

    cards.push({
      chapterId,
      chapterNumber: ch?.chapterNumber ?? qItems[0]?.chapterNumber ?? statsRow?.chapterNumber ?? 0,
      chapterTitle: ch?.title ?? qItems[0]?.chapterTitle ?? statsRow?.title ?? null,
      chapterStatus: ch?.status ? String(ch.status) : (statsRow?.status ?? null),
      gateSummaries,
      totalPendingCount,
      totalReworkCount,
      completedPages,
      totalPages,
      oldestSubmittedAt,
      oldestStageName,
      oldestPageNumber,
      defaultStageId: defaultStage?.id ?? null,
      defaultStageName: defaultStage?.name ?? null,
      resolvedChangeRequests: statsRow?.resolvedChangeRequests ?? 0,
      openFindings: statsRow?.openFindings ?? 0,
    });
  }

  return cards.sort((a, b) => {
    if (a.totalPendingCount > 0 && b.totalPendingCount === 0) return -1;
    if (a.totalPendingCount === 0 && b.totalPendingCount > 0) return 1;
    if (a.totalPendingCount > 0 && b.totalPendingCount > 0) {
      const ta = a.oldestSubmittedAt
        ? new Date(a.oldestSubmittedAt).getTime()
        : Number.POSITIVE_INFINITY;
      const tb = b.oldestSubmittedAt
        ? new Date(b.oldestSubmittedAt).getTime()
        : Number.POSITIVE_INFINITY;
      if (ta !== tb) return ta - tb;
    }
    return a.chapterNumber - b.chapterNumber;
  });
}

export function resolveGridStages(
  grid: TaskGridDto | null,
  pipelineStages: PipelineStageDto[],
): ScrollStageInfo[] {
  const pipeById = new Map(pipelineStages.map((s) => [s.id, s]));
  const pageStageIds = new Set(
    (grid?.tasks ?? [])
      .filter((t) => t.pageId && t.status !== 'Cancelled')
      .map((t) => t.pipelineStageId),
  );

  const source: ScrollStageInfo[] =
    (grid?.stages ?? []).length > 0
      ? (grid?.stages ?? [])
          .filter((s) => s.isEnabled !== false && pipeById.get(s.id)?.isEnabled !== false)
          .map((s) => {
            const base = pipeById.get(s.id);
            return {
              id: s.id,
              name: s.name,
              slug: base?.slug ?? s.name.toLowerCase(),
              stageOrder: s.stageOrder,
              allowedRole: s.allowedRole ?? base?.allowedRole ?? null,
              track: base?.track ?? null,
              isApprovalGate: s.isApprovalGate,
              isEnabled: s.isEnabled,
            };
          })
      : pipelineStages
          .filter((s) => s.isEnabled !== false)
          .map((s) => ({
            id: s.id,
            name: s.name,
            slug: s.slug ?? s.name.toLowerCase(),
            stageOrder: s.stageOrder,
            allowedRole: s.allowedRole ?? null,
            track: s.track ?? null,
            isApprovalGate: s.isApprovalGate,
            isEnabled: s.isEnabled,
          }));

  const sorted = [...source].sort((a, b) => a.stageOrder - b.stageOrder);
  if (pageStageIds.size > 0) {
    const withPageTasks = sorted.filter((s) => pageStageIds.has(s.id));
    if (withPageTasks.length > 0) return withPageTasks;
  }
  return sorted.filter((s) => !SCRIPT_PATTERN.test(s.slug) && !SCRIPT_PATTERN.test(s.name));
}

export function pickPencilStage(stages: ScrollStageInfo[]): ScrollStageInfo | null {
  const explicit = stages.find((s) => isPencilStage(s));
  if (explicit) return explicit;
  const trackA = stages.find((s) => !isLetteringStage(s));
  return trackA ?? stages[0] ?? null;
}

export function pickFinalStages(stages: ScrollStageInfo[]): ScrollStageInfo[] {
  const pencil = pickPencilStage(stages);
  const others = stages.filter((s) => s.id !== pencil?.id);
  return others.length > 0 ? others : stages;
}

const isPendingReviewStatus = (status: string) =>
  status === 'Submitted' || status === 'UnderReview';

export function pickDefaultTaskForPage(
  pageTasks: StageTaskDto[],
  stages: ScrollStageInfo[],
  mode: ScrollReviewMode,
): StageTaskDto | null {
  const alive = pageTasks.filter((t) => t.status !== 'Cancelled');
  if (alive.length === 0) return null;

  const orderMap = new Map(stages.map((s) => [s.id, s.stageOrder]));
  const byOrderDesc = (a: StageTaskDto, b: StageTaskDto) =>
    (orderMap.get(b.pipelineStageId) ?? 0) - (orderMap.get(a.pipelineStageId) ?? 0);

  if (mode === 'pencil') {
    const pencil = pickPencilStage(stages);
    if (pencil) {
      const match = alive.find((t) => t.pipelineStageId === pencil.id);
      if (match) return match;
    }
    return [...alive].sort(
      (a, b) => (orderMap.get(a.pipelineStageId) ?? 0) - (orderMap.get(b.pipelineStageId) ?? 0),
    )[0];
  }

  const finalStages = pickFinalStages(stages);
  const finalIds = new Set(finalStages.map((s) => s.id));
  const pool = alive.filter((t) => finalIds.has(t.pipelineStageId));
  const candidates = pool.length > 0 ? pool : alive;

  const pending = candidates
    .filter((t) => isPendingReviewStatus(String(t.status)))
    .sort(byOrderDesc);
  if (pending.length > 0) return pending[0];

  const rework = candidates.filter((t) => String(t.status) === 'ReworkRequired').sort(byOrderDesc);
  if (rework.length > 0) return rework[0];

  return [...candidates].sort(byOrderDesc)[0];
}

export function toSubmissionDtos(
  chapterId: string,
  taskId: string,
  rawSubs: StageTaskSubmissionDto[],
): SubmissionDto[] {
  return rawSubs.map((s) => ({
    id: s.id,
    assignmentId: taskId,
    chapterId,
    submittedByUserId: s.submittedByUserId,
    attemptNumber: s.attemptNumber,
    status: s.status as SubmissionDto['status'],
    submittedAt: s.submittedAt,
    decidedByUserId: s.decidedByUserId ?? undefined,
    decidedAt: s.decidedAt ?? undefined,
    decisionComment: s.decisionComment ?? undefined,
    artworkReferenceIds: s.artworkReferenceIds ?? [],
    panelLayout: parseStageTaskPanelLayout(s.panelLayoutJson),
    canvasVersions: parseStageTaskCanvasVersions(s.canvasVersionsJson),
  }));
}

export function toSyntheticAssignment(
  seriesId: string,
  chapterId: string,
  task: StageTaskDto,
  stage: ScrollStageInfo | undefined,
  lot: StageTaskLotDto | undefined,
  pageLabel: string,
): AssignmentDto {
  return {
    id: task.id,
    seriesId,
    chapterId,
    entityType: task.pageId ? 'Page' : 'Chapter',
    targetEntityId: task.pageId ?? chapterId,
    pipelineStageId: task.pipelineStageId,
    stageName: stage?.name ?? 'Stage',
    stageOrder: stage?.stageOrder ?? 99,
    assigneeUserId: task.assigneeUserId ?? lot?.assigneeUserId ?? '',
    assignedRole: (lot?.assignedRole ||
      stage?.allowedRole ||
      'Artist') as AssignmentDto['assignedRole'],
    brief: lot?.brief?.trim() || `${stage?.name ?? 'Stage'} · ${pageLabel}`,
    dueDate: lot?.dueDate ?? null,
    priority: 'Medium' as AssignmentDto['priority'],
    status: task.status as AssignmentDto['status'],
    impactReviewReason: task.isInputOutdated ? task.outdatedReason || null : null,
    createdAt: task.startedAt ?? new Date().toISOString(),
  };
}

export function filterChangeRequestsForTask(
  allCrs: ChangeRequestDto[],
  pageId: string,
  task: StageTaskDto | null,
): ChangeRequestDto[] {
  if (!task) return [];
  return allCrs.filter((cr) => {
    const stageTaskId = (cr as ChangeRequestDto & { stageTaskId?: string | null }).stageTaskId;
    if (stageTaskId && stageTaskId === task.id) return true;
    if (cr.assignmentId === task.id) return true;
    if (cr.pageId === pageId && cr.pipelineStageId === task.pipelineStageId) return true;
    return false;
  });
}

export function groupReviewQueueByChapter(
  chapters: ChapterDto[],
  queueItems: TaskGridReviewItemDto[],
  pipelineStages: PipelineStageDto[],
): ChapterReviewGroup[] {
  const stageOrderById = new Map(pipelineStages.map((s) => [s.id, s.stageOrder]));
  const chapterById = new Map(chapters.map((c) => [c.id, c]));
  const itemsByChapter = new Map<string, TaskGridReviewItemDto[]>();

  for (const item of queueItems) {
    const list = itemsByChapter.get(item.chapterId) ?? [];
    list.push(item);
    itemsByChapter.set(item.chapterId, list);
  }

  const allChapterIds = new Set<string>([...chapters.map((c) => c.id), ...itemsByChapter.keys()]);

  const groups: ChapterReviewGroup[] = [];
  for (const chapterId of allChapterIds) {
    const ch = chapterById.get(chapterId);
    const items = itemsByChapter.get(chapterId) ?? [];
    const firstItem = items[0];

    const stageMap = new Map<string, ChapterStagePendingCount>();
    let oldestTime = Number.POSITIVE_INFINITY;
    let oldestSubmittedAt: string | null = null;
    let oldestStageName: string | null = null;
    let oldestPageNumber: number | null = null;
    let underReviewCount = 0;
    let submittedCount = 0;

    for (const item of items) {
      if (item.status === 'UnderReview') underReviewCount += 1;
      else submittedCount += 1;

      const existing = stageMap.get(item.pipelineStageId);
      if (existing) {
        existing.count += 1;
      } else {
        stageMap.set(item.pipelineStageId, {
          stageId: item.pipelineStageId,
          stageName: item.stageName,
          stageOrder: stageOrderById.get(item.pipelineStageId) ?? 99,
          count: 1,
        });
      }

      if (item.submittedAt) {
        const ts = new Date(item.submittedAt).getTime();
        if (!Number.isNaN(ts) && ts < oldestTime) {
          oldestTime = ts;
          oldestSubmittedAt = item.submittedAt;
          oldestStageName = item.stageName;
          oldestPageNumber = item.pageNumber ?? null;
        }
      }
    }

    groups.push({
      chapterId,
      chapterNumber: ch?.chapterNumber ?? firstItem?.chapterNumber ?? 0,
      chapterTitle: ch?.title ?? firstItem?.chapterTitle ?? null,
      chapterStatus: ch?.status ? String(ch.status) : null,
      pendingCount: items.length,
      underReviewCount,
      submittedCount,
      stageCounts: [...stageMap.values()].sort(
        (a, b) => a.stageOrder - b.stageOrder || a.stageName.localeCompare(b.stageName),
      ),
      oldestSubmittedAt,
      oldestStageName,
      oldestPageNumber,
    });
  }

  return groups.sort((a, b) => {
    if (a.pendingCount > 0 && b.pendingCount === 0) return -1;
    if (a.pendingCount === 0 && b.pendingCount > 0) return 1;
    if (a.pendingCount > 0 && b.pendingCount > 0) {
      const ta = a.oldestSubmittedAt
        ? new Date(a.oldestSubmittedAt).getTime()
        : Number.POSITIVE_INFINITY;
      const tb = b.oldestSubmittedAt
        ? new Date(b.oldestSubmittedAt).getTime()
        : Number.POSITIVE_INFINITY;
      if (ta !== tb) return ta - tb;
    }
    return a.chapterNumber - b.chapterNumber;
  });
}

export function formatWaitDuration(
  isoDate: string | null | undefined,
  lang: 'vi' | 'en',
  nowMs = Date.now(),
): string | null {
  if (!isoDate) return null;
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return null;
  const diffMin = Math.max(0, Math.floor((nowMs - ts) / 60_000));
  if (diffMin < 60) {
    const mins = Math.max(1, diffMin);
    return lang === 'vi' ? `${mins} phút` : `${mins}m`;
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return lang === 'vi' ? `${diffHours} giờ` : `${diffHours}h`;
  }
  const diffDays = Math.floor(diffHours / 24);
  return lang === 'vi' ? `${diffDays} ngày` : `${diffDays}d`;
}
