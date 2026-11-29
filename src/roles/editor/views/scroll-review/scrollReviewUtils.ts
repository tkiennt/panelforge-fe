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
import type { BibleEntryDto } from '@/services/bible.service';
import type {
  ChapterDto,
  ChapterReadinessDto,
  ScriptVersionRow,
  ScriptVersionRowCast,
} from '@/services/chapter.service';
import type { PipelineStageDto } from '@/services/pipeline.service';

export type ScrollReviewMode = 'pencil' | 'final';

export type EditorDeskPhase = 'preprod' | 'production' | 'acceptance';

export type AcceptanceSubStatus = 'waiting_producer' | 'approved_waiting_handoff' | 'handed_off';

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
  phase: EditorDeskPhase;
  acceptanceStatus: AcceptanceSubStatus | null;
  scriptStatus: string;
  scriptSubmittedAt: string | null;
  bibleRequiredTotal: number;
  bibleReadyCount: number;
  bibleRemainingCount: number;
  firstGateName: string | null;
  firstGateApprovedPages: number;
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

export interface ScrollScriptPanelNode {
  key: string;
  pageNumber: number;
  panelNumber: number;
  panelId: string | null;
  direction: string;
  boundingBox: string | null;
  castRevisions: ScriptVersionRowCast[];
  lines: ScriptVersionRow[];
}

export interface ScrollScriptPageNode {
  pageNumber: number;
  pageId: string | null;
  panels: ScrollScriptPanelNode[];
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
 * TASK-394 (A): Phân loại chương vào 3 tab Tiền kỳ / Sản xuất / Nghiệm thu
 * dựa trên `chapterStatus` + `production.completedPages/totalPages` của `/readiness`.
 */
export function classifyChapterDeskPhase(input: {
  chapterStatus?: string | null;
  completedPages: number;
  totalPages: number;
  isHandedOff?: boolean;
}): { phase: EditorDeskPhase; acceptanceStatus: AcceptanceSubStatus | null } {
  const status = String(input.chapterStatus ?? 'PreProduction');
  if (status === 'HandedOffAndPublished' || input.isHandedOff) {
    return { phase: 'acceptance', acceptanceStatus: 'handed_off' };
  }
  if (status === 'ChapterApproved') {
    return { phase: 'acceptance', acceptanceStatus: 'approved_waiting_handoff' };
  }
  if (status === 'InProduction') {
    if (input.totalPages > 0 && input.completedPages >= input.totalPages) {
      return { phase: 'acceptance', acceptanceStatus: 'waiting_producer' };
    }
    return { phase: 'production', acceptanceStatus: null };
  }
  return { phase: 'preprod', acceptanceStatus: null };
}

/**
 * TASK-394 (A): Chọn tab mặc định cho Bàn duyệt Editor:
 * tab đầu tiên có việc chờ Editor (Tiền kỳ → Sản xuất); không có việc chờ thì Sản xuất.
 */
export function pickDefaultDeskPhase(input: {
  preprodWaitingCount: number;
  productionWaitingCount: number;
}): EditorDeskPhase {
  if (input.preprodWaitingCount > 0) return 'preprod';
  if (input.productionWaitingCount > 0) return 'production';
  return 'production';
}

/**
 * TASK-390 (A.3) / TASK-394 (A): Gom thẻ chương kèm dữ liệu `/readiness` (giai đoạn, kịch bản, Bible,
 * tiến độ cổng duyệt đầu tiên & tiến độ xong hết, số chờ từng cổng, bài chờ lâu nhất).
 */
export function buildUnifiedChapterCards(
  chapters: ChapterDto[],
  gridsByChapter: Map<string, TaskGridDto>,
  queueItems: TaskGridReviewItemDto[],
  gateStages: ScrollStageInfo[],
  statsChapters: ChapterReviewStatsDto[] = [],
  readinessByChapter: ReadonlyMap<string, ChapterReadinessDto> = new Map(),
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
    ...readinessByChapter.keys(),
  ]);

  const cards: UnifiedChapterCardSummary[] = [];

  for (const chapterId of allChapterIds) {
    const ch = chapterById.get(chapterId);
    const grid = gridsByChapter.get(chapterId);
    const qItems = gateQueueByChapter.get(chapterId) ?? [];
    const statsRow = statsByChapter.get(chapterId);
    const readiness = readinessByChapter.get(chapterId);

    const pendingByStage = new Map<string, number>();
    const gateSummaries: GatePendingSummary[] = sortedGates.map((gate) => {
      const stageTasks = (grid?.tasks ?? []).filter(
        (tk) => tk.pageId && tk.pipelineStageId === gate.id && tk.status !== 'Cancelled',
      );
      const readinessStage = readiness?.production?.stages?.find((s) => s.stageId === gate.id);
      let pendingCount = 0;
      let approvedCount = 0;
      let reworkCount = 0;
      const totalPages =
        stageTasks.length > 0
          ? stageTasks.length
          : (readiness?.production?.totalPages ?? grid?.pages?.length ?? 0);

      if (stageTasks.length > 0) {
        for (const tk of stageTasks) {
          const st = String(tk.status);
          if (st === 'Submitted' || st === 'UnderReview') pendingCount += 1;
          else if (st === 'Approved') approvedCount += 1;
          else if (st === 'ReworkRequired') reworkCount += 1;
        }
      } else {
        pendingCount =
          qItems.filter((item) => item.pipelineStageId === gate.id).length ||
          readinessStage?.submittedTasks ||
          0;
        approvedCount = readinessStage?.approvedTasks ?? 0;
        reworkCount = readinessStage?.reworkTasks ?? 0;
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
      readiness?.production?.totalPages ??
      grid?.pages?.length ??
      Math.max(ch?.pagesCount ?? 0, ...gateSummaries.map((g) => g.totalPages));
    const completedPages =
      readiness?.production?.completedPages ?? finalGateSummary?.approvedCount ?? 0;

    // Cổng duyệt đầu tiên (động từ isApprovalGate, không hard-code tên)
    const firstGate = sortedGates[0] ?? null;
    const firstGateBreakdown = firstGate
      ? readiness?.production?.stages?.find((s) => s.stageId === firstGate.id)
      : [...(readiness?.production?.stages ?? [])].sort((a, b) => a.stageOrder - b.stageOrder)[0];
    const firstGateName = firstGate?.name ?? firstGateBreakdown?.stageName ?? null;
    const firstGateApprovedPages =
      firstGateBreakdown?.approvedTasks ?? gateSummaries[0]?.approvedCount ?? 0;

    const chapterStatus =
      readiness?.chapterStatus != null
        ? String(readiness.chapterStatus)
        : ch?.status
          ? String(ch.status)
          : (statsRow?.status ?? null);
    const { phase, acceptanceStatus } = classifyChapterDeskPhase({
      chapterStatus,
      completedPages,
      totalPages,
      isHandedOff: Boolean(readiness?.isHandedOff ?? ch?.isHandedOff),
    });

    const scriptStatus = String(
      readiness?.script?.scriptStatus ?? ch?.scriptStatus ?? statsRow?.scriptStatus ?? 'Draft',
    );
    const bibleRequiredTotal = readiness?.bible?.requiredTotal ?? 0;
    const bibleReadyCount = readiness?.bible?.readyCount ?? 0;
    const bibleRemainingCount = Math.max(0, bibleRequiredTotal - bibleReadyCount);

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
      chapterNumber:
        readiness?.chapterNumber ??
        ch?.chapterNumber ??
        qItems[0]?.chapterNumber ??
        statsRow?.chapterNumber ??
        0,
      chapterTitle:
        readiness?.chapterTitle ?? ch?.title ?? qItems[0]?.chapterTitle ?? statsRow?.title ?? null,
      chapterStatus,
      phase,
      acceptanceStatus,
      scriptStatus,
      scriptSubmittedAt: ch?.scriptSubmittedAt ?? null,
      bibleRequiredTotal,
      bibleReadyCount,
      bibleRemainingCount,
      firstGateName,
      firstGateApprovedPages,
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

/**
 * TASK-394 (B): Gom các hàng kịch bản bản sản xuất thành cây Trang → Panel → Dòng
 * phục vụ cột trái 'Kịch bản' đồng bộ cuộn với cột Bản vẽ.
 */
export function groupScriptRowsByPage(rows: ScriptVersionRow[]): ScrollScriptPageNode[] {
  const pagesMap = new Map<
    number,
    { pageNumber: number; pageId: string | null; panels: Map<number, ScrollScriptPanelNode> }
  >();

  const ensurePage = (pageNumber: number, pageId?: string | null) => {
    let pageNode = pagesMap.get(pageNumber);
    if (!pageNode) {
      pageNode = { pageNumber, pageId: pageId ?? null, panels: new Map() };
      pagesMap.set(pageNumber, pageNode);
    } else if (pageId && !pageNode.pageId) {
      pageNode.pageId = pageId;
    }
    return pageNode;
  };

  const ensurePanel = (
    pageNode: { pageNumber: number; panels: Map<number, ScrollScriptPanelNode> },
    panelNumber: number,
    row?: ScriptVersionRow,
  ) => {
    const normalizedPanel = panelNumber > 0 ? panelNumber : 1;
    let panelNode = pageNode.panels.get(normalizedPanel);
    if (!panelNode) {
      panelNode = {
        key: row?.key || `panel:${pageNode.pageNumber}.${normalizedPanel}`,
        pageNumber: pageNode.pageNumber,
        panelNumber: normalizedPanel,
        panelId: row?.entityId ?? null,
        direction: row?.type === 'panel' ? (row.text ?? '').trim() : '',
        boundingBox: row?.boundingBox ?? null,
        castRevisions: row?.castRevisions ? [...row.castRevisions] : [],
        lines: [],
      };
      pageNode.panels.set(normalizedPanel, panelNode);
    } else if (row?.type === 'panel') {
      if (row.entityId && !panelNode.panelId) panelNode.panelId = row.entityId;
      if (row.text && !panelNode.direction) panelNode.direction = row.text.trim();
      if (row.boundingBox && !panelNode.boundingBox) panelNode.boundingBox = row.boundingBox;
      if (row.castRevisions && row.castRevisions.length > 0) {
        panelNode.castRevisions = [...row.castRevisions];
      }
    }
    return panelNode;
  };

  for (const row of rows) {
    if (row.page <= 0) continue;
    if (row.type === 'page') {
      ensurePage(row.page, row.entityId);
    } else if (row.type === 'panel') {
      const pageNode = ensurePage(row.page);
      ensurePanel(pageNode, row.panel, row);
    } else {
      const pageNode = ensurePage(row.page);
      const panelNode = ensurePanel(pageNode, row.panel);
      panelNode.lines.push(row);
    }
  }

  return [...pagesMap.values()]
    .sort((a, b) => a.pageNumber - b.pageNumber)
    .map((p) => ({
      pageNumber: p.pageNumber,
      pageId: p.pageId,
      panels: [...p.panels.values()].sort((a, b) => a.panelNumber - b.panelNumber),
    }));
}

const VISUAL_BIBLE_CATEGORY_ORDER: Record<string, number> = {
  character: 0,
  '0': 0,
  location: 1,
  '1': 1,
  prop: 2,
  '2': 2,
};

const normalizeEntityText = (value?: string | null) =>
  (value ?? '').trim().toLowerCase().replace(/:+$/, '');

/**
 * TASK-394 (B): Lọc thực thể Series Bible (Nhân vật / Bối cảnh / Đạo cụ) xuất hiện ở trang đang xem
 * dựa theo thực thể được gắn trong kịch bản trang đó (`refs`, `castRevisions`, và tên người nói).
 */
export function filterBibleEntriesForPage(
  bibleEntries: BibleEntryDto[],
  scriptRows: ScriptVersionRow[],
  pageNumber: number | null | undefined,
): BibleEntryDto[] {
  if (!pageNumber || bibleEntries.length === 0 || scriptRows.length === 0) return [];

  const attachedIds = new Set<string>();
  const speakerNames = new Set<string>();

  for (const row of scriptRows) {
    if (row.page !== pageNumber) continue;
    for (const ref of row.refs ?? []) {
      if (ref.entryId) attachedIds.add(ref.entryId);
    }
    for (const cast of row.castRevisions ?? []) {
      if (cast.entryId) attachedIds.add(cast.entryId);
    }
    if ((row.type === 'Dialogue' || row.type === 'Thought') && row.label) {
      const norm = normalizeEntityText(row.label);
      if (norm) speakerNames.add(norm);
    }
  }

  if (attachedIds.size === 0 && speakerNames.size === 0) return [];

  const matched: BibleEntryDto[] = [];
  const seen = new Set<string>();

  for (const entry of bibleEntries) {
    if (seen.has(entry.id)) continue;
    const catKey = String(entry.category).toLowerCase();
    if (!(catKey in VISUAL_BIBLE_CATEGORY_ORDER)) continue;

    const byId = attachedIds.has(entry.id);
    const bySpeaker =
      speakerNames.size > 0 &&
      (speakerNames.has(normalizeEntityText(entry.name)) ||
        (entry.code ? speakerNames.has(normalizeEntityText(entry.code)) : false) ||
        (entry.aliases ?? []).some((alias) => speakerNames.has(normalizeEntityText(alias))));

    if (byId || bySpeaker) {
      seen.add(entry.id);
      matched.push(entry);
    }
  }

  return matched.sort((a, b) => {
    const catA = VISUAL_BIBLE_CATEGORY_ORDER[String(a.category).toLowerCase()] ?? 99;
    const catB = VISUAL_BIBLE_CATEGORY_ORDER[String(b.category).toLowerCase()] ?? 99;
    if (catA !== catB) return catA - catB;
    return a.name.localeCompare(b.name);
  });
}
