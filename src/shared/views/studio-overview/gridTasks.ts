import type { AssignmentStatus, MyWorkStudioDto, WorkspaceAssignmentDto } from '@/types/pipeline';

const OPEN_GRID_STATUSES = new Set([
  'Assigned',
  'InProgress',
  'Submitted',
  'UnderReview',
  'ReworkRequired',
]);

/** Ô Task Grid còn mở của tôi trong một Studio, quy về dạng một việc để đếm/hiện trên thẻ series. */
export const gridTasksFor = (
  studios: MyWorkStudioDto[],
  workspaceId: string,
  pageLabel: string,
): WorkspaceAssignmentDto[] =>
  studios
    .filter((s) => s.workspaceId === workspaceId)
    .flatMap((s) => s.lots)
    .filter((lot) => lot.status === 'Active')
    .flatMap((lot) =>
      lot.tasks
        .filter((cell) => OPEN_GRID_STATUSES.has(cell.status))
        .map(
          (cell) =>
            ({
              id: cell.id,
              seriesId: lot.seriesId,
              seriesTitle: lot.seriesTitle,
              chapterNumber: lot.chapterNumber,
              stageName: lot.stageName,
              scopeLabel:
                cell.pageNumber != null
                  ? `${lot.stageName} · ${pageLabel} ${cell.pageNumber}`
                  : lot.stageName,
              brief: lot.brief ?? null,
              dueDate: lot.dueDate ?? null,
              status: cell.status as AssignmentStatus,
            }) as WorkspaceAssignmentDto,
        ),
    );
