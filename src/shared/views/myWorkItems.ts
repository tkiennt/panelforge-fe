import type { MyTaskLotDto, MyWorkStudioDto, TaskGridReviewItemDto } from '@/types/pipeline';
import { isLettererLot } from '@/roles/letterer/hooks/useLettererTodos';
import { isOpenTaskLot, isOpenWorkCell } from '@/shared/lib/personalWork';
import { workDeadlineBucket } from '@/shared/lib/workDisplay';
import {
  buildArtistDeskUrl,
  buildChapterProductionUrl,
  buildLettererDeskUrl,
  buildSeriesWorkBoardUrl,
  buildScriptEditorUrl,
  buildTaskReviewUrl,
} from '@/app/routePaths';

export type WorkBucket = 'inProgress' | 'rework' | 'toReview';

interface WorkItem {
  key: string;
  bucket: WorkBucket;
  workspaceId: string;
  workspaceName: string;
  role: string;
  seriesId: string;
  chapterId: string;
  seriesTitle: string;
  chapterNumber: number;
  chapterTitle?: string | null;
  brief?: string | null;
  stageName: string;
  dueDate?: string | null;
  isOverdue: boolean;
  pages: number[];
  /** Các Panel bị gắn cờ cần sửa (ReworkRequired / isInputOutdated) theo từng trang trong lô. */
  flaggedTargets: Array<{ pageId: string; panelIds: string[] }>;
  href: string;
  waitingReview?: boolean;
  isInProgress?: boolean;
  isStartable?: boolean;
  reworkCount?: number;
  startableCount?: number;
  outdatedCount?: number;
  note?: string | null;
}

const roleKey = (role: unknown) => String(role ?? '').toUpperCase();

/** Công đoạn Letter dùng bàn chữ, kể cả khi người được giao là Artist. */
export const lotHref = (workspaceId: string, lot: MyTaskLotDto): string => {
  const role = roleKey(lot.assignedRole);
  if (role === 'WRITER')
    return buildScriptEditorUrl(workspaceId, lot.seriesId, { chapterId: lot.chapterId });
  // Việc Duyệt mở thẳng tab Duyệt trang của chương, không quay về hàng chờ cả series.
  if (role === 'EDITOR')
    return buildChapterProductionUrl(workspaceId, lot.seriesId, {
      chapterId: lot.chapterId,
      tab: 'review',
    });
  if (role === 'PRODUCER')
    return buildSeriesWorkBoardUrl(workspaceId, lot.seriesId, { chapterId: lot.chapterId });
  const cell = lot.tasks.find((c) => isOpenWorkCell(c) && c.pageNumber != null);
  const firstPage = cell?.pageNumber ?? undefined;
  if (isLettererLot(lot))
    return buildLettererDeskUrl(workspaceId, lot.seriesId, {
      chapterId: lot.chapterId,
      page: firstPage,
    });
  return buildArtistDeskUrl(workspaceId, lot.seriesId, {
    chapterId: lot.chapterId,
    page: firstPage,
    stageId: lot.pipelineStageId,
  });
};

/** Gom việc của mọi Studio thành danh sách phẳng, chia nhóm Đang làm / Cần sửa / Chờ duyệt. */
export const flattenMyWork = (studios: MyWorkStudioDto[]): WorkItem[] =>
  studios.flatMap((s) => [
    ...s.lots.filter(isOpenTaskLot).map((lot): WorkItem => ({
      key: `lot-${lot.id}`,
      bucket: lot.tasks.some((c) => c.status === 'ReworkRequired') ? 'rework' : 'inProgress',
      workspaceId: s.workspaceId,
      workspaceName: s.workspaceName,
      role: roleKey(lot.assignedRole),
      seriesId: lot.seriesId,
      chapterId: lot.chapterId,
      seriesTitle: lot.seriesTitle,
      chapterNumber: lot.chapterNumber,
      chapterTitle: lot.chapterTitle,
      brief: lot.brief,
      stageName: lot.stageName,
      dueDate: lot.dueDate,
      isOverdue: lot.isOverdue,
      pages: lot.tasks
        .filter(isOpenWorkCell)
        .map((c) => c.pageNumber)
        .filter((n): n is number => n != null),
      flaggedTargets: lot.tasks
        .filter(
          (c) =>
            (c.status === 'ReworkRequired' || c.isInputOutdated) &&
            Boolean(c.pageId) &&
            (c.flaggedPanelIds?.length ?? 0) > 0,
        )
        .map((c) => ({ pageId: c.pageId as string, panelIds: c.flaggedPanelIds ?? [] })),
      href: lotHref(s.workspaceId, lot),
      waitingReview: lot.tasks
        .filter(isOpenWorkCell)
        .every((c) => ['Submitted', 'UnderReview'].includes(c.status)),
      isInProgress: lot.tasks.some((c) => c.status === 'InProgress'),
      isStartable: lot.tasks.some((c) => isOpenWorkCell(c) && c.isStartable),
      reworkCount: lot.tasks.filter((c) => c.status === 'ReworkRequired').length,
      startableCount: lot.tasks.filter(
        (c) => isOpenWorkCell(c) && c.isStartable && c.status !== 'ReworkRequired',
      ).length,
      outdatedCount: lot.tasks.filter((c) => isOpenWorkCell(c) && c.isInputOutdated).length,
      note:
        lot.tasks.find((c) => isOpenWorkCell(c) && c.lastDecisionComment)?.lastDecisionComment ??
        lot.tasks.find((c) => isOpenWorkCell(c) && c.reopenReason)?.reopenReason,
    })),
    ...(s.scriptChapters ?? []).map((chapter): WorkItem => ({
      key: `script-${chapter.chapterId}`,
      bucket: 'inProgress',
      workspaceId: s.workspaceId,
      workspaceName: s.workspaceName,
      role: 'WRITER',
      seriesId: chapter.seriesId,
      chapterId: chapter.chapterId,
      seriesTitle: chapter.seriesTitle,
      chapterNumber: chapter.chapterNumber,
      chapterTitle: chapter.chapterTitle,
      stageName: 'Script',
      dueDate: chapter.dueDate,
      isOverdue: workDeadlineBucket(chapter.dueDate) === 'overdue',
      pages: [],
      flaggedTargets: [],
      href: buildScriptEditorUrl(s.workspaceId, chapter.seriesId, { chapterId: chapter.chapterId }),
      waitingReview: chapter.status === 'InReview',
      isInProgress: chapter.status === 'Draft',
      isStartable: chapter.status === 'Draft',
    })),
    ...s.reviewQueue.map((item: TaskGridReviewItemDto): WorkItem => ({
      key: `review-${item.taskId}`,
      bucket: 'toReview',
      workspaceId: s.workspaceId,
      workspaceName: s.workspaceName,
      role: 'EDITOR',
      seriesId: item.seriesId,
      chapterId: item.chapterId,
      seriesTitle: item.seriesTitle,
      chapterNumber: item.chapterNumber,
      chapterTitle: item.chapterTitle,
      stageName: item.stageName,
      isOverdue: false,
      pages: item.pageNumber != null ? [item.pageNumber] : [],
      flaggedTargets: [],
      href: buildTaskReviewUrl(s.workspaceId, item.seriesId, item.taskId, item.chapterId),
    })),
  ]);
