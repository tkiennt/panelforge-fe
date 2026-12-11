import type { QueryClient } from '@tanstack/react-query';

/** Readiness của chương: một khoá cho mọi màn đọc `GET /chapters/{id}/readiness`. */
export const chapterReadinessQueryKey = (chapterId: string) =>
  ['chapter-readiness', chapterId] as const;

/** Lưới việc của chương ở các màn Producer (tab chương, tổng quan series/studio, đội ngũ). */
export const taskGridQueryKey = (chapterId: string) => ['chapters', chapterId, 'taskGrid'] as const;

/**
 * Mọi khoá cache đọc trạng thái sản xuất của một chương. Màn Editor/Letterer còn dùng họ
 * `['task-grid', id]` cho lưới, nên một thao tác của Producer làm mới cả hai họ.
 */
export const chapterProductionQueryKeys = (chapterId: string): readonly unknown[][] => [
  ['chapter', chapterId],
  ['chapter-readiness', chapterId],
  ['chapters', chapterId],
  ['task-grid', chapterId],
  ['me', 'work'],
  ['chapter-editions', chapterId],
  ['letterer-edition-tasks'],
];

/** Làm mới readiness, lưới việc và ấn bản sau một thao tác đổi trạng thái chương. */
export const invalidateChapterProduction = (
  queryClient: QueryClient,
  chapterId: string,
  seriesId?: string,
) =>
  Promise.all([
    ...chapterProductionQueryKeys(chapterId).map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
    ...(seriesId ? [queryClient.invalidateQueries({ queryKey: ['series', seriesId] })] : []),
  ]);
