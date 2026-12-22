import type { SystemRole, WorkspaceRole } from '@/types';
import { getRoleDefaultPath } from '@/roles/roles';
import { isAdminRole, resolveCurrentWorkspaceRole } from './workspaceRoleGuard';
import {
  buildArtistTaskGridUrl,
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
import {
  CONTRIBUTOR_ROLE_CONFIG,
  type ContributorChapterTab,
  type ContributorRole,
} from '@/shared/features/production/contributorChapterConfig';

export interface RouteRoleProps {
  currentWorkspaceRole?: WorkspaceRole | null;
  activeProjectRoles?: string[];
  currentRole?: SystemRole | string;
  /**
   * Vai studio/series của URL hiện tại đã được Backend xác nhận. `false` thì route chọn màn theo vai
   * phải chờ; bỏ trống (test, màn không cần vai) coi như đã xác nhận.
   */
  roleResolved?: boolean;
}

/** Admin dùng vai hệ thống của phiên hiện tại. */
export const isSystemAdmin = (currentRole?: SystemRole | string): boolean =>
  isAdminRole(currentRole);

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

const production = (ctx: RedirectContext, tab?: ProductionTab | ContributorChapterTab) =>
  buildChapterProductionUrl(ctx.workspaceId, ctx.seriesId, {
    chapterId: ctx.chapterId,
    tab,
    page: ctx.search.get('page'),
    pageId: ctx.search.get('pageId'),
    lang: ctx.search.get('lang'),
    stage: ctx.search.get('stage') ?? ctx.search.get('stageId'),
  });

const isProductionRole = (role: string) =>
  isProducer(role) || isEditor(role) || role === 'LETTERER';

/** Studio cũ dùng `?tab=` cho các màn nay đã có trang riêng trên thanh trái. */
const LEGACY_STUDIO_TAB_TARGETS: Record<string, Record<string, string>> = {
  PRODUCER: {
    members: 'members',
    schedule: 'schedule?view=release',
    audit: 'settings?section=audit',
    automation: 'settings',
  },
  EDITOR: { schedule: 'schedule?view=release' },
};

/**
 * Trang chủ studio theo vai, 1 bước: `?tab=` cũ đi thẳng tới trang riêng của nó; Editor không có tab
 * nên bỏ `tab`.
 */
export const toStudioHome: RedirectResolver = (ctx) => {
  const tab = ctx.search.get('tab');
  if (tab) {
    const target = LEGACY_STUDIO_TAB_TARGETS[ctx.role]?.[tab];
    if (target) return buildWorkspacePath(ctx.workspaceId, target);
    if (isEditor(ctx.role)) {
      const rest = new URLSearchParams(ctx.search);
      rest.delete('tab');
      return withSearch(buildWorkspacePath(ctx.workspaceId), rest);
    }
  }
  return withSearch(buildWorkspacePath(ctx.workspaceId), ctx.search);
};

/** `S?tab=` cũ cần đổi đường dẫn (trang chủ studio dùng để quyết định có chuyển hay không). */
export const needsStudioHomeRedirect = (role: string, search: URLSearchParams): boolean => {
  const tab = search.get('tab');
  if (!tab) return false;
  return Boolean(LEGACY_STUDIO_TAB_TARGETS[role]?.[tab]) || isEditor(role);
};

/** Producer không có màn Cần duyệt: mở Bảng việc studio, giữ mọi bộ lọc (series, chapter, stage…). */
export const toStudioBoard: RedirectResolver = (ctx) =>
  withSearch(buildStudioBoardUrl(ctx.workspaceId), ctx.search);

/**
 * `chapters?chapterId=`, `review` (và `production` của vai chưa có màn Sản xuất chương): Artist về lưới
 * việc, Writer về soạn kịch bản, vai khác (Publisher…) về trang chủ series của vai.
 */
export const fromChapterManagement: RedirectResolver = (ctx) => {
  if (isProductionRole(ctx.role)) return production(ctx);
  if (ctx.role === 'ARTIST') {
    return buildArtistTaskGridUrl(ctx.workspaceId, ctx.seriesId, ctx.chapterId);
  }
  if (ctx.role === 'WRITER') {
    return buildScriptEditorUrl(ctx.workspaceId, ctx.seriesId, { chapterId: ctx.chapterId });
  }
  if (ctx.role === 'PUBLISHER' && ctx.chapterId) {
    return buildSeriesPath(
      ctx.workspaceId,
      ctx.seriesId,
      `chapters/${encodeURIComponent(ctx.chapterId)}/publishing`,
    );
  }
  return seriesHome(ctx);
};

/** `crew` cũ: Ê-kíp là popup trên thanh tiêu đề Series (RDS-V02), mở bằng `?crew=1`. */
export const toSeriesCrewDialog: RedirectResolver = (ctx) =>
  `${buildSeriesPath(ctx.workspaceId, ctx.seriesId, 'overview')}?crew=1`;

/** `workspace?tab=progress|chapters|crew` (Producer/Editor). */
export const fromProductionWorkspace: RedirectResolver = (ctx) =>
  ctx.search.get('tab') === 'crew' ? toSeriesCrewDialog(ctx) : production(ctx, 'grid');

/** `read`, `chapters/:cid/reader`, `producer|editor/chapters/:cid/reader`. */
export const fromChapterReader: RedirectResolver = (ctx) => {
  if (isProducer(ctx.role) || isEditor(ctx.role)) return production(ctx, 'read');
  if (ctx.role === 'WRITER') {
    return ctx.chapterId
      ? buildRoleChapterReaderUrl('writer', ctx.workspaceId, ctx.seriesId, ctx.chapterId)
      : buildSeriesReaderUrl(ctx.workspaceId, ctx.seriesId);
  }
  // Q6 (plan 17): Artist, Letterer đọc bộ truyện, chỉ chương đã duyệt.
  if (ctx.role === 'ARTIST' || ctx.role === 'LETTERER') {
    return buildSeriesReaderUrl(ctx.workspaceId, ctx.seriesId, { chapterId: ctx.chapterId });
  }
  return seriesHome(ctx);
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
  if (isProducer(ctx.role)) return fromSeriesWorkBoard(ctx);
  return seriesHome(ctx);
};

/** Bảng việc series (`work`, `board` cũ): mọi vai mở tab Bảng việc/Phân công của chương, giữ bộ lọc. */
export const fromSeriesWorkBoard: RedirectResolver = (ctx) => {
  const url = buildChapterProductionUrl(ctx.workspaceId, ctx.seriesId, {
    chapterId: ctx.chapterId,
    tab: 'grid',
  });
  const query = new URLSearchParams(url.split('?')[1] ?? '');
  for (const key of ['flags', 'st', 'assignee', 'q', 'view', 'group']) {
    const value = ctx.search.get(key);
    if (value) query.set(key, value);
  }
  return `${url.split('?')[0]}?${query.toString()}`;
};

/**
 * Editor không còn bảng việc riêng: lọc theo series thì mở tab Phân công (chỉ xem) của series đó,
 * không thì về Cần duyệt, danh sách việc cấp studio của Editor.
 */
export const fromEditorStudioBoard: RedirectResolver = (ctx) => {
  const seriesId = ctx.search.get('series');
  if (!seriesId) return buildEditorReviewQueueUrl(ctx.workspaceId);
  const rest = new URLSearchParams(ctx.search);
  rest.delete('series');
  return fromSeriesWorkBoard({
    ...ctx,
    seriesId,
    chapterId: rest.get('chapter') ?? undefined,
    search: rest,
  });
};

/** Màn chọn chương của vai khác (`script`, `artist`, `letterer`) khi Producer mở. */
export const toProductionTab =
  (tab?: ProductionTab): RedirectResolver =>
  (ctx) =>
    production(ctx, tab);

/**
 * Q7 plan 17: màn chọn chương V2 (`script`, `artist`, `letterer`) của Writer/Artist/Letterer → khung
 * chương, 1 bước, giữ chương và trang. Không ghi `tab` thì mở tab Việc của tôi của vai.
 */
export const toContributorChapter =
  (tab?: 'script'): RedirectResolver =>
  (ctx) =>
    production(ctx, tab ?? CONTRIBUTOR_ROLE_CONFIG[ctx.role as ContributorRole]?.mineTab);

/**
 * Spec V3 §13: Writer mở thẳng trình soạn của chương; chưa rõ chương thì về Tổng quan series, nơi
 * có danh sách chương và nút tạo chương.
 */
export const toWriterScript: RedirectResolver = (ctx) =>
  ctx.chapterId
    ? buildScriptEditorUrl(ctx.workspaceId, ctx.seriesId, { chapterId: ctx.chapterId })
    : buildSeriesPath(ctx.workspaceId, ctx.seriesId, 'overview');

/**
 * Bible của Producer/Editor dùng `entry` và `rev` ngoài workbench.
 * Workbench dùng `revisionId` để mở đúng bản tạo hình.
 */
export const toCanonicalBible: RedirectResolver = (ctx) => {
  const next = new URLSearchParams(ctx.search);
  const entry = ctx.search.get('entry') ?? ctx.search.get('entityId');
  const revision = ctx.search.get('revisionId');
  next.delete('entityId');
  next.delete('tab');
  if (entry) next.set('entry', entry);
  if (revision && !next.has('workbench')) {
    next.delete('revisionId');
    if (!next.has('rev')) next.set('rev', revision);
  }
  return withSearch(buildSeriesPath(ctx.workspaceId, ctx.seriesId, 'bible'), next);
};

export const hasLegacyBibleParams = (search: URLSearchParams): boolean =>
  search.has('entityId') ||
  search.has('tab') ||
  (search.has('revisionId') && !search.has('workbench'));

export const toSeriesSubPath =
  (subPath: string): RedirectResolver =>
  (ctx) =>
    withSearch(buildSeriesPath(ctx.workspaceId, ctx.seriesId, subPath), ctx.search);

/** `chapters/:chapterId/script/review` → `script/editor?chapterId=&tab=` (1 màn kịch bản duy nhất). */
export const fromScriptReview: RedirectResolver = (ctx) =>
  buildScriptEditorUrl(ctx.workspaceId, ctx.seriesId, {
    chapterId: ctx.chapterId,
    tab: ctx.search.get('tab') ?? undefined,
  });

/** `review` (series) cũ: vai có Sản xuất chương giữ nguyên tham số; vai khác về màn của mình, 1 bước. */
export const fromSeriesReview: RedirectResolver = (ctx) =>
  isProductionRole(ctx.role)
    ? withSearch(buildSeriesPath(ctx.workspaceId, ctx.seriesId, 'production'), ctx.search)
    : fromChapterManagement(ctx);
