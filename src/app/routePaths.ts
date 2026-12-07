/**
 * Canonical route builders for PanelForge FE (Routes v2): the only place that spells studio and
 * series URLs. Studio screens live under /workspaces/:workspaceId, series screens under
 * /workspaces/:workspaceId/series/:seriesId; legacy paths are redirected in routes.tsx.
 */

const withQuery = (path: string, query: URLSearchParams): string => {
  const qStr = query.toString();
  return qStr ? `${path}?${qStr}` : path;
};

export const buildWorkspacePath = (workspaceId: string, subPath?: string): string => {
  const base = `/workspaces/${encodeURIComponent(workspaceId)}`;
  if (!subPath) return base;
  const cleanSub = subPath.startsWith('/') ? subPath.slice(1) : subPath;
  return `${base}/${cleanSub}`;
};

export const buildSeriesPath = (
  workspaceId: string,
  seriesId: string,
  subPath?: string,
): string => {
  const base = `/workspaces/${encodeURIComponent(workspaceId)}/series/${encodeURIComponent(seriesId)}`;
  if (!subPath) return base;
  const cleanSub = subPath.startsWith('/') ? subPath.slice(1) : subPath;
  return `${base}/${cleanSub}`;
};

/** Tổng quan studio: trang chủ studio là gốc workspace (`/overview` cũ được chuyển về đây). */
export const buildStudioOverviewUrl = (workspaceId: string): string =>
  buildWorkspacePath(workspaceId);

/** Tổng quan series: đích của mắt xích series và mọi link "mở series". */
export const buildSeriesOverviewUrl = (workspaceId: string, seriesId: string): string =>
  buildSeriesPath(workspaceId, seriesId, 'overview');

/** Bảng việc cấp studio. `flags` là bộ lọc nhanh của TaskBoard (vd `overdue`). */
export const buildStudioBoardUrl = (
  workspaceId: string,
  params?: { seriesId?: string; flags?: string; assigneeId?: string; statuses?: string },
): string => {
  const query = new URLSearchParams();
  if (params?.seriesId) query.set('series', params.seriesId);
  if (params?.assigneeId) query.set('assignee', params.assigneeId);
  if (params?.flags) query.set('flags', params.flags);
  if (params?.statuses) query.set('st', params.statuses);
  return withQuery(buildWorkspacePath(workspaceId, 'board'), query);
};

export const buildEditorReviewQueueUrl = (workspaceId: string, seriesId?: string): string => {
  const query = new URLSearchParams();
  if (seriesId) query.set('series', seriesId);
  return withQuery(buildWorkspacePath(workspaceId, 'review-queue'), query);
};

export const buildSeriesReviewQueueUrl = (workspaceId: string, seriesId: string): string =>
  buildSeriesPath(workspaceId, seriesId, 'review-queue');

export const buildStudioScheduleUrl = (
  workspaceId: string,
  params?: { view?: 'production' | 'release'; seriesId?: string },
): string => {
  const query = new URLSearchParams();
  if (params?.view) query.set('view', params.view);
  if (params?.seriesId) query.set('series', params.seriesId);
  return withQuery(buildWorkspacePath(workspaceId, 'schedule'), query);
};

/** Bảng việc khoá theo series. */
export const buildSeriesWorkBoardUrl = (
  workspaceId: string,
  seriesId: string,
  params?: { chapterId?: string; flags?: string; statuses?: string },
): string => {
  const query = new URLSearchParams();
  if (params?.chapterId) query.set('chapter', params.chapterId);
  if (params?.flags) query.set('flags', params.flags);
  if (params?.statuses) query.set('st', params.statuses);
  return withQuery(buildSeriesPath(workspaceId, seriesId, 'work'), query);
};

export type ProductionTab =
  'pre' | 'script' | 'grid' | 'read' | 'review' | 'postproduction' | 'languages' | 'translations';

/** Sản xuất chương: màn chương duy nhất của Producer và Editor. */
export const buildChapterProductionUrl = (
  workspaceId: string,
  seriesId: string,
  params?: {
    chapterId?: string;
    tab?: ProductionTab | string;
    page?: number | string | null;
    /** Trang theo id (link thông báo); màn sản xuất đổi ra ?page= khi đã tải trang. */
    pageId?: string | null;
    lang?: string | null;
    sub?: string;
    stage?: string | null;
  },
): string => {
  const query = new URLSearchParams();
  if (params?.chapterId) query.set('chapter', params.chapterId);
  if (params?.tab) query.set('tab', params.tab);
  if (params?.page !== undefined && params?.page !== null) query.set('page', String(params.page));
  if (params?.pageId) query.set('pageId', params.pageId);
  if (params?.lang) query.set('lang', params.lang);
  if (params?.sub) query.set('sub', params.sub);
  if (params?.stage) query.set('stage', params.stage);
  return withQuery(buildSeriesPath(workspaceId, seriesId, 'production'), query);
};

export const buildEditorTranslationReviewUrl = (
  workspaceId: string,
  seriesId: string,
  chapterId: string,
  lang: string,
  page?: string | null,
): string =>
  buildChapterProductionUrl(workspaceId, seriesId, {
    chapterId,
    tab: 'translations',
    lang,
    page,
  });

export const buildArtistDeskUrl = (
  workspaceId: string,
  seriesId: string,
  params?: {
    chapterId?: string;
    assignmentId?: string;
    stageId?: string;
    page?: number | string;
    tab?: string;
    from?: 'grid';
  },
): string => {
  const query = new URLSearchParams();
  if (params?.chapterId) query.set('chapterId', params.chapterId);
  if (params?.assignmentId) query.set('assignmentId', params.assignmentId);
  if (params?.stageId) query.set('stage', params.stageId);
  if (params?.page !== undefined && params?.page !== null) query.set('page', String(params.page));
  if (params?.tab) query.set('tab', params.tab);
  if (params?.from) query.set('from', params.from);
  return withQuery(buildSeriesPath(workspaceId, seriesId, 'artist/desk'), query);
};

/** Lưới công đoạn của chương: tab `grid` của khung chương (route V2 `workspace` chỉ còn chuyển hướng). */
export const buildArtistTaskGridUrl = (
  workspaceId: string,
  seriesId: string,
  chapterId?: string,
): string => buildChapterProductionUrl(workspaceId, seriesId, { chapterId, tab: 'grid' });

/** Mẫu route của bàn chữ Letterer (L09), dùng với `matchPath`. */
export const LETTERER_DESK_ROUTE = '/workspaces/:workspaceId/series/:seriesId/letterer/desk';

/** Bàn chữ Letterer. `page` là số trang, `lang` mở chế độ dịch. */
export const buildLettererDeskUrl = (
  workspaceId: string,
  seriesId: string,
  params: {
    chapterId: string;
    page?: number | null;
    pageId?: string | null;
    lang?: string;
    from?: 'script' | 'grid';
  },
): string => {
  const query = new URLSearchParams({ chapter: params.chapterId });
  if (params.pageId) query.set('pageId', params.pageId);
  if (params.page != null) query.set('page', String(params.page));
  if (params.lang) query.set('lang', params.lang);
  if (params.from) query.set('from', params.from);
  return withQuery(buildSeriesPath(workspaceId, seriesId, 'letterer/desk'), query);
};

export const buildScriptEditorUrl = (
  workspaceId: string,
  seriesId: string,
  params?: {
    chapterId?: string;
    assignmentId?: string;
    from?: 'grid' | 'script';
  },
): string => {
  const query = new URLSearchParams();
  if (params?.chapterId) query.set('chapterId', params.chapterId);
  if (params?.assignmentId) query.set('assignmentId', params.assignmentId);
  if (params?.from) query.set('from', params.from);
  return withQuery(buildSeriesPath(workspaceId, seriesId, 'script/editor'), query);
};

export type StudioReaderRole = 'writer' | 'editor' | 'producer';

/** Màn đọc chương theo vai; chỉ Writer còn màn riêng, Producer/Editor được chuyển sang tab Đọc chương. */
export const buildRoleChapterReaderUrl = (
  role: StudioReaderRole,
  workspaceId: string,
  seriesId: string,
  chapterId: string,
): string =>
  buildSeriesPath(
    workspaceId,
    seriesId,
    `${role}/chapters/${encodeURIComponent(chapterId)}/reader`,
  );

/** Đọc bộ truyện của Writer (`read`). */
export const buildSeriesReaderUrl = (
  workspaceId: string,
  seriesId: string,
  params?: {
    chapterId?: string;
    pageId?: string;
  },
): string => {
  const query = new URLSearchParams();
  if (params?.chapterId) query.set('chapterId', params.chapterId);
  if (params?.pageId) query.set('pageId', params.pageId);
  return withQuery(buildSeriesPath(workspaceId, seriesId, 'read'), query);
};

export const buildScriptReviewUrl = (
  workspaceId: string,
  seriesId: string,
  chapterId: string,
  tab?: 'entities' | 'comments' | 'changes' | 'checks',
): string => {
  const query = tab ? `?tab=${encodeURIComponent(tab)}` : '';
  return buildSeriesPath(
    workspaceId,
    seriesId,
    `chapters/${encodeURIComponent(chapterId)}/script/review${query}`,
  );
};

export const buildChapterReviewUrl = (
  workspaceId: string,
  seriesId: string,
  chapterId: string,
  tab?: 'changes' | 'checklist' | 'consistency',
): string => {
  const query = tab ? `?tab=${encodeURIComponent(tab)}` : '';
  return buildSeriesPath(
    workspaceId,
    seriesId,
    `chapters/${encodeURIComponent(chapterId)}/review${query}`,
  );
};

export const buildTaskReviewUrl = (
  workspaceId: string,
  seriesId: string,
  taskId: string,
  chapterId?: string,
): string => {
  if (chapterId) {
    return buildSeriesPath(
      workspaceId,
      seriesId,
      `chapters/${encodeURIComponent(chapterId)}/review/${encodeURIComponent(taskId)}`,
    );
  }
  return buildSeriesPath(workspaceId, seriesId, `review/${encodeURIComponent(taskId)}`);
};

/**
 * Series Bible. Producer/Editor đọc `entry` (id mục); `search` (tên/mã) chỉ màn Bible của
 * Writer/Artist đọc.
 */
export const buildBibleUrl = (
  workspaceId: string,
  seriesId: string,
  params?: {
    entry?: string | null;
    search?: string | null;
    /** Mở thẳng khung Chi tiết của mục (mọi vai), kèm `revisionId` để chọn đúng thời kỳ. */
    entityId?: string | null;
    /**
     * Mở thẳng workbench Chi tiết của mục cho mọi vai. Khác `entityId`, route Bible của
     * Editor/Producer không đổi tham số này về chế độ xem trước (`entry`/`rev`).
     */
    workbench?: string | null;
    revisionId?: string | null;
  },
): string => {
  const query = new URLSearchParams();
  if (params?.entry) query.set('entry', params.entry);
  if (params?.entityId) query.set('entityId', params.entityId);
  if (params?.workbench) query.set('workbench', params.workbench);
  if ((params?.entityId || params?.workbench) && params.revisionId)
    query.set('revisionId', params.revisionId);
  if (params?.search) query.set('search', params.search);
  return withQuery(buildSeriesPath(workspaceId, seriesId, 'bible'), query);
};

/**
 * Q45 (Plan 19): màn "AI sinh ảnh" của Series. Editor mở AI Studio (sinh/chốt ảnh panel), Producer xem trạng thái và tiến độ.
 * `chapter` / `page` (số trang) / `panel` (id) chỉ màn của Editor đọc.
 */
export const buildSeriesAiImagesUrl = (
  workspaceId: string,
  seriesId: string,
  params?: { chapter?: string | null; page?: number | string | null; panel?: string | null },
): string => {
  const query = new URLSearchParams();
  if (params?.chapter) query.set('chapter', params.chapter);
  if (params?.chapter && params.page != null && params.page !== '')
    query.set('page', String(params.page));
  if (params?.chapter && params.panel) query.set('panel', params.panel);
  return withQuery(buildSeriesPath(workspaceId, seriesId, 'ai-images'), query);
};

/*
 * Link không biết vai người mở (thông báo, link chia sẻ): trỏ vào đường dẫn điều phối, route chuyển
 * tiếp 1 bước theo vai đã xác nhận của series đích (xem legacyRedirectTargets.ts).
 */

/** Có bài chờ duyệt: Editor → Cần duyệt của series, Producer → Bảng việc của chương, vai khác → trang chủ. */
export const buildReviewInboxUrl = (
  workspaceId: string,
  seriesId: string,
  chapterId?: string,
): string => {
  const query = new URLSearchParams();
  if (chapterId) query.set('chapter', chapterId);
  return withQuery(buildSeriesPath(workspaceId, seriesId, 'editor/desk'), query);
};

/** Trang chờ duyệt: Editor → tab Duyệt trang, Producer → tab Đọc chương, đúng trang và công đoạn. */
export const buildPageReviewUrl = (
  workspaceId: string,
  seriesId: string,
  chapterId: string,
  params?: { pageId?: string | null; stage?: string | null },
): string => {
  const query = new URLSearchParams();
  if (params?.pageId) query.set('pageId', params.pageId);
  if (params?.stage) query.set('stage', params.stage);
  return withQuery(
    buildSeriesPath(
      workspaceId,
      seriesId,
      `chapters/${encodeURIComponent(chapterId)}/review/scroll`,
    ),
    query,
  );
};

/** Chương sẵn sàng/đã phát hành: Producer → Hậu kỳ, Editor → Đọc chương, vai khác → trang chủ. */
export const buildChapterReleaseUrl = (
  workspaceId: string,
  seriesId: string,
  chapterId: string,
): string =>
  withQuery(
    buildSeriesPath(workspaceId, seriesId, 'export'),
    new URLSearchParams({ chapter: chapterId }),
  );
