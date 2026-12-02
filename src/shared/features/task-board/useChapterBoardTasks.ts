import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { assignmentService } from '@/services/assignment.service';
import { workspaceService, type WorkspaceMemberDto } from '@/services/workspace.service';
import { isLayoutGateBlocked } from '@/shared/lib/taskGridSelection';
import type { TaskGridDto } from '@/types/pipeline';
import { columnOf, type BoardSeries, type BoardTask } from './taskBoardModel';

export interface LockedChapter {
  id: string;
  chapterNumber: number;
  title?: string | null;
}

export const taskGridQueryKey = (chapterId: string) => ['chapters', chapterId, 'taskGrid'];
export const workspaceMembersQueryKey = (workspaceId: string) => [
  'workspaces',
  workspaceId,
  'members',
];

/**
 * Mọi ô việc chưa duyệt của một chương, lấy từ lưới công đoạn. Khác nguồn việc đang hoạt động
 * của series, nguồn này có cả việc chưa giao và việc chờ duyệt bố cục, nên dùng được để giao việc.
 */
export function mapGridToBoardTasks(
  grid: TaskGridDto,
  chapter: LockedChapter,
  series: BoardSeries,
  members: WorkspaceMemberDto[],
  now: number,
): BoardTask[] {
  const stages = new Map(grid.stages.map((s) => [s.id, s]));
  const firstStage = [...grid.stages].sort((a, b) => a.stageOrder - b.stageOrder)[0];
  const pages = new Map(grid.pages.map((p) => [p.id, p.pageNumber]));
  const lots = new Map(grid.lots.map((l) => [l.id, l]));
  const names = new Map(members.map((m) => [m.userId, m.fullName || m.email.split('@')[0]]));

  return grid.tasks.flatMap((task): BoardTask[] => {
    const stage = stages.get(task.pipelineStageId);
    if (!stage || task.status === 'Cancelled' || task.status === 'Approved') return [];
    const lot = task.lotId ? lots.get(task.lotId) : undefined;
    const dueDate = lot?.dueDate ?? null;
    const waiting =
      task.pageId && isLayoutGateBlocked(grid, task.pageId, stage.id) ? firstStage?.name : null;
    const base = {
      taskId: task.id,
      chapterId: chapter.id,
      chapterNumber: chapter.chapterNumber,
      chapterTitle: chapter.title,
      pageId: task.pageId,
      pageNumber: task.pageId ? (pages.get(task.pageId) ?? null) : null,
      pipelineStageId: stage.id,
      stageName: stage.name,
      stageOrder: stage.stageOrder,
      isApprovalGate: stage.isApprovalGate,
      status: task.status,
      assigneeUserId: task.assigneeUserId,
      assigneeName: task.assigneeUserId ? (names.get(task.assigneeUserId) ?? null) : null,
      dueDate,
      isOverdue: lot?.isOverdue ?? (dueDate !== null && new Date(dueDate).getTime() < now),
      startedAt: task.startedAt,
      openChangeRequests: 0,
      isInputOutdated: task.isInputOutdated,
      awaitingStageName: waiting ?? null,
      seriesId: series.id,
      seriesTitle: series.title,
      seriesColorClass: series.colorClass,
      gridTask: task,
    };
    return [{ ...base, columnId: columnOf(base) }];
  });
}

/**
 * Việc của chương cho bảng nhúng: lấy đủ ô từ lưới, ô nào cũng có trong nguồn việc đang hoạt động
 * thì giữ dữ liệu giàu hơn của nguồn đó (số yêu cầu sửa, người duyệt), thêm việc dịch của chương.
 */
export function mergeChapterTasks(
  activeTasks: BoardTask[],
  gridTasks: BoardTask[],
  chapterId: string,
): BoardTask[] {
  const active = new Map(
    activeTasks.filter((t) => t.chapterId === chapterId).map((t) => [t.taskId, t]),
  );
  const merged = gridTasks.map((task) => {
    const rich = active.get(task.taskId);
    return rich
      ? { ...rich, gridTask: task.gridTask, awaitingStageName: task.awaitingStageName }
      : task;
  });
  const translations = activeTasks.filter((t) => t.chapterId === chapterId && t.languageCode);
  return [...merged, ...translations];
}

export function useChapterBoardTasks(
  workspaceId: string,
  chapter: LockedChapter | undefined,
  series: BoardSeries | undefined,
  now: number,
) {
  const gridQuery = useQuery({
    queryKey: taskGridQueryKey(chapter?.id ?? ''),
    queryFn: () => assignmentService.getTaskGrid(chapter!.id),
    enabled: Boolean(chapter?.id),
  });
  const membersQuery = useQuery({
    queryKey: workspaceMembersQueryKey(workspaceId),
    queryFn: () => workspaceService.getMembers(workspaceId),
    enabled: Boolean(workspaceId && chapter),
  });

  const tasks = useMemo(
    () =>
      chapter && series && gridQuery.data
        ? mapGridToBoardTasks(gridQuery.data, chapter, series, membersQuery.data ?? [], now)
        : null,
    [chapter, series, gridQuery.data, membersQuery.data, now],
  );

  return {
    tasks,
    grid: gridQuery.data ?? null,
    isLoading: Boolean(chapter) && gridQuery.isPending,
    error: gridQuery.error,
    refetch: gridQuery.refetch,
  };
}
