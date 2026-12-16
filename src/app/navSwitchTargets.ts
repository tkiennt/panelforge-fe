import { buildSeriesOverviewUrl, buildSeriesPath, buildWorkspacePath } from './routePaths';

/**
 * Đích khi đổi studio / series trên breadcrumb (plan 17 §3.3, §3.4, TASK-42.6 #2). Mỗi đích là route
 * cuối, không đi qua đường chuyển hướng (`/overview` cũ của studio, `series/:sid` index).
 */

/** Trang con cấp studio mà mọi vai sáng tác đều có. */
const STUDIO_PAGES = new Set(['my-work', 'schedule', 'board']);

/** Trang con cấp series theo vai (plan 17 §4.2). Bộ lọc/chương của series cũ không mang sang. */
const SERIES_PAGES: Record<string, ReadonlySet<string>> = {
  WRITER: new Set([
    'overview',
    'script-pool',
    'story',
    'production',
    'work',
    'bible',
    'read',
    'my-work',
  ]),
  ARTIST: new Set(['overview', 'story', 'production', 'work', 'bible', 'read']),
  LETTERER: new Set(['overview', 'story', 'production', 'work', 'bible', 'read']),
};

const SERIES_PATH = /^\/workspaces\/[^/]+\/series\/[^/]+\/?(.*)$/;
const STUDIO_PATH = /^\/workspaces\/[^/]+\/?([^/]*)/;

/** Đổi studio: giữ trang cấp studio đang đứng; trong series (series không có ở studio khác) về tổng quan studio. */
export const studioSwitchPath = (pathname: string, targetWorkspaceId: string): string => {
  if (!SERIES_PATH.test(pathname)) {
    const page = STUDIO_PATH.exec(pathname)?.[1];
    if (page && STUDIO_PAGES.has(page)) return buildWorkspacePath(targetWorkspaceId, page);
  }
  return buildWorkspacePath(targetWorkspaceId);
};

/** Đổi series trong studio: giữ trang con nếu vai ở series mới có trang đó, không thì về tổng quan series. */
export const seriesSwitchPath = (
  pathname: string,
  search: string,
  workspaceId: string,
  targetSeriesId: string,
  targetRole: string | null | undefined,
): string => {
  // Lịch hạn mở từ trong series là trang studio lọc `?series=`: giữ lịch, đổi bộ lọc.
  if (STUDIO_PATH.exec(pathname)?.[1] === 'schedule') {
    return `${buildWorkspacePath(workspaceId, 'schedule')}?${new URLSearchParams({ series: targetSeriesId })}`;
  }
  const page = SERIES_PATH.exec(pathname)?.[1].split('/')[0] ?? '';
  const pages = SERIES_PAGES[String(targetRole ?? '').toUpperCase()];
  if (!page || !pages?.has(page)) return buildSeriesOverviewUrl(workspaceId, targetSeriesId);
  if (page === 'my-work') {
    // `my-work` của Writer chỉ còn chế độ góp ý; không có thì route chuyển về tổng quan.
    return new URLSearchParams(search).get('view') === 'feedback'
      ? `${buildSeriesPath(workspaceId, targetSeriesId, 'my-work')}?view=feedback`
      : buildSeriesOverviewUrl(workspaceId, targetSeriesId);
  }
  return buildSeriesPath(workspaceId, targetSeriesId, page);
};
