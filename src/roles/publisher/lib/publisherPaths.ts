import { buildSeriesPath, buildWorkspacePath } from '@/app/routePaths';

/**
 * Spec Q44 / plan 17 §3.7: Publisher là vai cấp Studio, mọi màn nằm trong khung `/workspaces/:ws/...`.
 * Cấp 2: Tổng quan · Chờ phát hành · Lịch phát hành · Doanh thu. Cấp 3: Tổng quan series · Ấn bản & giá · Doanh thu.
 * Cấp 4: Ấn bản & phát hành của một chương.
 */
export const publisherPaths = {
  overview: (workspaceId: string) => buildWorkspacePath(workspaceId),
  queue: (workspaceId: string) => buildWorkspacePath(workspaceId, 'my-work'),
  schedule: (workspaceId: string) => buildWorkspacePath(workspaceId, 'schedule'),
  revenue: (workspaceId: string) => buildWorkspacePath(workspaceId, 'revenue'),
  payments: (workspaceId: string) => buildWorkspacePath(workspaceId, 'revenue/payments'),
  readerStats: (workspaceId: string) => buildWorkspacePath(workspaceId, 'revenue/readers'),
  series: (workspaceId: string, seriesId: string) =>
    buildSeriesPath(workspaceId, seriesId, 'overview'),
  seriesPricing: (workspaceId: string, seriesId: string) =>
    buildSeriesPath(workspaceId, seriesId, 'publishing'),
  seriesRevenue: (workspaceId: string, seriesId: string) =>
    buildSeriesPath(workspaceId, seriesId, 'revenue'),
  chapter: (workspaceId: string, seriesId: string, chapterId: string) =>
    buildSeriesPath(workspaceId, seriesId, `chapters/${encodeURIComponent(chapterId)}/publishing`),
};
