import type { MyTaskLotDto, MyWorkStudioDto, TaskGridReviewItemDto } from '@/types/pipeline';
import { isLettererLot } from '@/roles/letterer/hooks/useLettererTodos';
import {
  buildArtistDeskUrl,
  buildEditorReviewQueueUrl,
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
  seriesTitle: string;
  chapterNumber: number;
  chapterTitle?: string | null;
  stageName: string;
  dueDate?: string | null;
  isOverdue: boolean;
  pages: number[];
  /** Các Panel bị gắn cờ cần sửa (ReworkRequired / isInputOutdated) theo từng trang trong lô. */
  flaggedTargets: Array<{ pageId: string; panelIds: string[] }>;
  href: string;
}

const roleKey = (role: unknown) => String(role ?? '').toUpperCase();

/** Công đoạn Letter dùng bàn chữ, kể cả khi người được giao là Artist. */
export const lotHref = (workspaceId: string, lot: MyTaskLotDto): string => {
  const role = roleKey(lot.assignedRole);
  if (role === 'WRITER')
    return buildScriptEditorUrl(workspaceId, lot.seriesId, { chapterId: lot.chapterId });
  if (role === 'EDITOR') return buildEditorReviewQueueUrl(workspaceId, lot.seriesId);
  if (role === 'PRODUCER')
    return buildSeriesWorkBoardUrl(workspaceId, lot.seriesId, { chapterId: lot.chapterId });
  const firstPage = lot.tasks.find((c) => c.pageNumber != null)?.pageNumber ?? undefined;
  if (isLettererLot(lot))
    return buildLettererDeskUrl(workspaceId, lot.seriesId, {
      chapterId: lot.chapterId,
      page: firstPage,
    });
  return buildArtistDeskUrl(workspaceId, lot.seriesId, {
    chapterId: lot.chapterId,
    page: firstPage,
  });
};

/** Gom việc của mọi Studio thành danh sách phẳng, chia nhóm Đang làm / Cần sửa / Chờ duyệt. */
export const flattenMyWork = (studios: MyWorkStudioDto[]): WorkItem[] =>
  studios.flatMap((s) => [
    ...s.lots.map((lot): WorkItem => ({
      key: `lot-${lot.id}`,
      bucket: lot.tasks.some((c) => c.status === 'ReworkRequired') ? 'rework' : 'inProgress',
      workspaceId: s.workspaceId,
      workspaceName: s.workspaceName,
      role: roleKey(lot.assignedRole),
      seriesTitle: lot.seriesTitle,
      chapterNumber: lot.chapterNumber,
      chapterTitle: lot.chapterTitle,
      stageName: lot.stageName,
      dueDate: lot.dueDate,
      isOverdue: lot.isOverdue,
      pages: lot.tasks.map((c) => c.pageNumber).filter((n): n is number => n != null),
      flaggedTargets: lot.tasks
        .filter(
          (c) =>
            (c.status === 'ReworkRequired' || c.isInputOutdated) &&
            Boolean(c.pageId) &&
            (c.flaggedPanelIds?.length ?? 0) > 0,
        )
        .map((c) => ({ pageId: c.pageId as string, panelIds: c.flaggedPanelIds ?? [] })),
      href: lotHref(s.workspaceId, lot),
    })),
    ...s.reviewQueue.map((item: TaskGridReviewItemDto): WorkItem => ({
      key: `review-${item.taskId}`,
      bucket: 'toReview',
      workspaceId: s.workspaceId,
      workspaceName: s.workspaceName,
      role: 'EDITOR',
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
