import type { SystemRole, WorkspaceRole } from '@/types';
import { getRoleDefaultPath } from '@/roles/roles';
import { resolveCurrentWorkspaceRole } from './workspaceRoleGuard';
import {
  buildArtistTaskGridUrl,
  buildBibleUrl,
  buildChapterProductionUrl,
  buildEditorReviewQueueUrl,
  buildRoleChapterReaderUrl,
  buildScriptEditorUrl,
  buildSeriesPath,
  buildSeriesReaderUrl,
  buildSeriesWorkBoardUrl,
  buildStudioBoardUrl,
  buildWorkspacePath,
  type ProductionTab,
} from './routePaths';

export interface RouteRoleProps {
  currentWorkspaceRole?: WorkspaceRole | null;
  activeProjectRoles?: string[];
  currentRole?: SystemRole | string;
}

export interface RedirectContext {
  role: string;
  workspaceId: string;
  seriesId: string;
  /** `:chapterId` của đường dẫn, nếu không có thì `?chapter=` hoặc `?chapterId=` cũ. */
  chapterId?: string;
  search: URLSearchParams;
}

export type RedirectResolver = (ctx: RedirectContext) => string;

export const useEffectiveRole = ({
  currentWorkspaceRole,
  activeProjectRoles,
  currentRole,
}: RouteRoleProps): string =>
  resolveCurrentWorkspaceRole(currentWorkspaceRole, activeProjectRoles, currentRole);

const withSearch = (path: string, search: URLSearchParams): string => {
  const qStr = search.toString();
  return qStr ? `${path}?${qStr}` : path;
};

const isProducer = (role: string) => role === 'PRODUCER';
const isEditor = (role: string) => role === 'EDITOR';

const seriesHome = (ctx: RedirectContext) =>
  getRoleDefaultPath(ctx.role, ctx.workspaceId, ctx.seriesId);

const production = (ctx: RedirectContext, tab?: ProductionTab) =>
  buildChapterProductionUrl(ctx.workspaceId, ctx.seriesId, {
    chapterId: ctx.chapterId,
    tab,
    page: ctx.search.get('page'),
    pageId: ctx.search.get('pageId'),
    lang: ctx.search.get('lang'),
    stage: ctx.search.get('stage'),
  });

/** `S/overview`, `S/series` → `S` (giữ tham số). */
export const toStudioHome: RedirectResolver = (ctx) =>
  withSearch(buildWorkspacePath(ctx.workspaceId), ctx.search);

/** Producer không có màn Cần duyệt: mở Bảng việc studio (giữ series). */
export const toStudioBoard: RedirectResolver = (ctx) =>
  buildStudioBoardUrl(ctx.workspaceId, { seriesId: ctx.search.get('series') ?? undefined });

/** `chapters?chapterId=` và `production` của vai không có màn Sản xuất chương. */
export const fromChapterManagement: RedirectResolver = (ctx) => {
  if (ctx.role === 'ARTIST') {
    return buildArtistTaskGridUrl(ctx.workspaceId, ctx.seriesId, ctx.chapterId);
  }
  if (ctx.role === 'WRITER') {
    return buildScriptEditorUrl(ctx.workspaceId, ctx.seriesId, { chapterId: ctx.chapterId });
  }
  return production(ctx);
};

/** `workspace?tab=progress|chapters|crew` (Producer/Editor). */
export const fromProductionWorkspace: RedirectResolver = (ctx) =>
  ctx.search.get('tab') === 'crew'
    ? buildSeriesPath(ctx.workspaceId, ctx.seriesId, 'crew')
    : production(ctx, 'grid');

/** `read`, `chapters/:cid/reader`, `producer|editor/chapters/:cid/reader`. */
export const fromChapterReader: RedirectResolver = (ctx) => {
  if (isProducer(ctx.role) || isEditor(ctx.role)) return production(ctx, 'read');
  if (ctx.role === 'WRITER' && ctx.chapterId) {
    return buildRoleChapterReaderUrl('writer', ctx.workspaceId, ctx.seriesId, ctx.chapterId);
  }
  return buildSeriesReaderUrl(ctx.workspaceId, ctx.seriesId, { chapterId: ctx.chapterId });
};

/** Màn duyệt cuộn cũ: Producer đọc chương, Editor duyệt trang. */
export const fromScrollReview: RedirectResolver = (ctx) => {
  if (isEditor(ctx.role)) return production(ctx, 'review');
  if (isProducer(ctx.role)) return production(ctx, 'read');
  return seriesHome(ctx);
};

/** `export`, `publishing`: Hậu kỳ của Producer; Editor không xuất bản nên mở Đọc chương. */
export const fromExport: RedirectResolver = (ctx) => {
  if (isProducer(ctx.role)) return production(ctx, 'postproduction');
  if (isEditor(ctx.role)) return production(ctx, 'read');
  return seriesHome(ctx);
};

/** `editor/dashboard[/:cid]`, `editor/desk`, `editor/review-scroll`. */
export const fromEditorDesk: RedirectResolver = (ctx) => {
  if (isEditor(ctx.role)) return buildEditorReviewQueueUrl(ctx.workspaceId, ctx.seriesId);
  if (isProducer(ctx.role)) {
    return buildSeriesWorkBoardUrl(ctx.workspaceId, ctx.seriesId, { chapterId: ctx.chapterId });
  }
  return seriesHome(ctx);
};

/** `board` (series) → `work`, giữ bộ lọc. */
export const toSeriesBoard: RedirectResolver = (ctx) =>
  withSearch(buildSeriesPath(ctx.workspaceId, ctx.seriesId, 'work'), ctx.search);

/** Màn chọn chương của vai khác (`script`, `artist`, `letterer`) khi Producer mở. */
export const toProductionTab =
  (tab?: ProductionTab): RedirectResolver =>
  (ctx) =>
    production(ctx, tab);

/** Bible của Producer/Editor đọc `entry`; `entityId` cũ đổi sang `entry`, `search`/`tab` bị bỏ. */
export const toCanonicalBible: RedirectResolver = (ctx) =>
  buildBibleUrl(ctx.workspaceId, ctx.seriesId, {
    entry: ctx.search.get('entry') ?? ctx.search.get('entityId'),
  });

export const hasLegacyBibleParams = (search: URLSearchParams): boolean =>
  search.has('entityId') || search.has('search') || search.has('tab');

export const toSeriesSubPath =
  (subPath: string): RedirectResolver =>
  (ctx) =>
    withSearch(buildSeriesPath(ctx.workspaceId, ctx.seriesId, subPath), ctx.search);
