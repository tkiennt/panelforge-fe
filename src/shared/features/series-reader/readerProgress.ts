import type { TaskGridDto } from '@/types';

const APPROVED_CHAPTER_STATUSES = new Set(['ChapterApproved', 'HandedOffAndPublished']);

/**
 * Số trang đã duyệt xong mọi công đoạn cấp trang đang bật.
 * `null` khi chưa có lưới việc: không đoán, thanh trên sẽ bỏ nhãn.
 */
export function countApprovedPages(
  chapterStatus: string | null | undefined,
  pageIds: string[],
  grid: TaskGridDto | null | undefined,
): { done: number; total: number } | null {
  const total = pageIds.length;
  if (total === 0) return null;
  if (APPROVED_CHAPTER_STATUSES.has(chapterStatus ?? '')) return { done: total, total };
  const pageStageIds = new Set(
    (grid?.stages ?? [])
      .filter((s) => s.isEnabled !== false && s.granularity !== 'Chapter')
      .map((s) => s.id),
  );
  if (!grid || pageStageIds.size === 0) return null;
  const done = pageIds.filter((pageId) => {
    const cells = grid.tasks.filter(
      (task) =>
        task.pageId === pageId &&
        pageStageIds.has(task.pipelineStageId) &&
        task.status !== 'Cancelled',
    );
    return cells.length > 0 && cells.every((task) => task.status === 'Approved');
  }).length;
  return { done, total };
}

/** Tên người làm theo vai trong chương, giữ thứ tự xuất hiện, bỏ trùng. */
export function chapterCredits(
  grid: TaskGridDto | null | undefined,
  memberNamesById: Record<string, string>,
): { artists: string[]; letterers: string[] } {
  const roleByStage = new Map(
    (grid?.stages ?? []).map((s) => [s.id, String(s.allowedRole ?? '').toLowerCase()]),
  );
  const pick = (role: string) => [
    ...new Set(
      (grid?.tasks ?? [])
        .filter(
          (task) => roleByStage.get(task.pipelineStageId) === role && task.status !== 'Cancelled',
        )
        .map((task) => (task.assigneeUserId ? memberNamesById[task.assigneeUserId] : undefined))
        .filter((name): name is string => Boolean(name)),
    ),
  ];
  return { artists: pick('artist'), letterers: pick('letterer') };
}
