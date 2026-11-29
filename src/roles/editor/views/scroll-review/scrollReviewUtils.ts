import type {
  AssignmentDto,
  ChangeRequestDto,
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

const PENCIL_PATTERN = /pencil|sketch|rough|thumbnail|phac|phác/i;
const LETTER_PATTERN = /letter|chữ|thoại|balloon/i;
const SCRIPT_PATTERN = /^script$|kịch bản/i;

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
