/**
 * Canonical route builders for PanelForge FE.
 * All workspace/series scoped screens live under /workspaces/:workspaceId/series/:seriesId/...
 */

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

export const buildEditorTranslationReviewUrl = (
  workspaceId: string, seriesId: string, chapterId: string, lang: string, page?: string | null,
): string => {
  const query = new URLSearchParams({ chapter: chapterId, tab: 'translations', lang });
  if (page) query.set('page', page);
  return buildSeriesPath(workspaceId, seriesId, `production?${query}`);
};

export const buildArtistDeskUrl = (
  workspaceId: string,
  seriesId: string,
  params?: {
    chapterId?: string;
    assignmentId?: string;
    page?: number | string;
    tab?: string;
  },
): string => {
  const query = new URLSearchParams();
  if (params?.chapterId) query.set('chapterId', params.chapterId);
  if (params?.assignmentId) query.set('assignmentId', params.assignmentId);
  if (params?.page !== undefined && params?.page !== null) query.set('page', String(params.page));
  if (params?.tab) query.set('tab', params.tab);
  const qStr = query.toString();
  return buildSeriesPath(workspaceId, seriesId, `artist/desk${qStr ? `?${qStr}` : ''}`);
};

/** Mẫu route của bàn chữ Letterer (L09), dùng với `matchPath`. */
export const LETTERER_DESK_ROUTE = '/workspaces/:workspaceId/series/:seriesId/letterer/desk';

/** Bàn chữ Letterer. `page` là số trang, `lang` mở chế độ dịch. */
export const buildLettererDeskUrl = (
  workspaceId: string,
  seriesId: string,
  params: { chapterId: string; page?: number | null; pageId?: string | null; lang?: string },
): string => {
  const query = new URLSearchParams({ chapter: params.chapterId });
  if (params.pageId) query.set('pageId', params.pageId);
  if (params.page != null) query.set('page', String(params.page));
  if (params.lang) query.set('lang', params.lang);
  return buildSeriesPath(workspaceId, seriesId, `letterer/desk?${query.toString()}`);
};

export const buildScriptEditorUrl = (
  workspaceId: string,
  seriesId: string,
  params?: {
    chapterId?: string;
    assignmentId?: string;
  },
): string => {
  const query = new URLSearchParams();
  if (params?.chapterId) query.set('chapterId', params.chapterId);
  if (params?.assignmentId) query.set('assignmentId', params.assignmentId);
  const qStr = query.toString();
  return buildSeriesPath(workspaceId, seriesId, `script/editor${qStr ? `?${qStr}` : ''}`);
};

export const buildEditorOverviewUrl = (workspaceId: string): string =>
  buildWorkspacePath(workspaceId, 'overview');

export const buildEditorReviewQueueUrl = (workspaceId: string, seriesId?: string): string =>
  buildWorkspacePath(
    workspaceId,
    seriesId ? `review-queue?series=${encodeURIComponent(seriesId)}` : 'review-queue',
  );

/**
 * Route sản xuất chương của Editor (E07-E12).
 * Query: chapter, tab, page, lang, sub
 */
export const buildEditorProductionUrl = (
  workspaceId: string,
  seriesId: string,
  params?: {
    chapterId?: string;
    tab?: 'script' | 'pipeline' | 'review' | 'read' | 'translations' | string;
    page?: number | string;
    /** Trang theo id (link thông báo); màn sản xuất đổi ra ?page= khi đã tải trang. */
    pageId?: string;
    lang?: string;
    sub?: string;
  },
): string => {
  const query = new URLSearchParams();
  if (params?.chapterId) query.set('chapter', params.chapterId);
  if (params?.tab) query.set('tab', params.tab);
  if (params?.page !== undefined && params?.page !== null) query.set('page', String(params.page));
  if (params?.pageId) query.set('pageId', params.pageId);
  if (params?.lang) query.set('lang', params.lang);
  if (params?.sub) query.set('sub', params.sub);
  const qStr = query.toString();
  return buildSeriesPath(workspaceId, seriesId, `production${qStr ? `?${qStr}` : ''}`);
};

/** Bàn duyệt cấp Series (Producer). Editor mở đường dẫn này sẽ được route chuyển sang review-queue. */
export const buildEditorDeskUrl = (
  workspaceId: string,
  seriesId: string,
  params?: {
    chapterId?: string;
    stageId?: string;
    phase?: 'preprod' | 'production' | 'acceptance';
  },
): string => {
  const query = new URLSearchParams();
  if (params?.phase) query.set('phase', params.phase);
  if (params?.chapterId) query.set('chapterId', params.chapterId);
  if (params?.stageId) query.set('stageId', params.stageId);
  const qStr = query.toString();
  return buildSeriesPath(workspaceId, seriesId, `editor/desk${qStr ? `?${qStr}` : ''}`);
};

/** Bản thử cũ (giữ alias redirect về editor/desk). */
export const buildEditorScrollDeskUrl = (workspaceId: string, seriesId: string): string =>
  buildSeriesPath(workspaceId, seriesId, 'editor/desk');

/** Màn duyệt tranh cả chương dạng cuộn dọc (TASK-385/387/390), lọc tuỳ chọn theo stageId và nhảy tới pageId. */
export const buildChapterScrollReviewUrl = (
  workspaceId: string,
  seriesId: string,
  chapterId: string,
  stageId?: string | null,
  pageId?: string | null,
): string => {
  const params = new URLSearchParams();
  if (stageId) params.set('stageId', stageId);
  if (pageId) params.set('pageId', pageId);
  const qStr = params.toString();
  return buildSeriesPath(
    workspaceId,
    seriesId,
    `chapters/${encodeURIComponent(chapterId)}/review/scroll${qStr ? `?${qStr}` : ''}`,
  );
};

/** Tổng quan duyệt cấp Series/chương (Producer; Editor bị chuyển về review-queue ở route). */
export const buildEditorDashboardUrl = (
  workspaceId: string,
  seriesId: string,
  chapterId?: string,
): string =>
  buildSeriesPath(
    workspaceId,
    seriesId,
    chapterId ? `editor/dashboard?chapter=${encodeURIComponent(chapterId)}` : 'editor/dashboard',
  );

/** AG-16: Màn hình "Việc đang làm" dùng chung Producer + Editor. */
export const buildWorkBoardUrl = (
  workspaceId: string,
  seriesId: string,
  params?: {
    phase?: 'pre' | 'in' | 'post';
    chapterId?: string;
  },
): string => {
  const query = new URLSearchParams();
  if (params?.phase) query.set('phase', params.phase);
  if (params?.chapterId) query.set('chapterId', params.chapterId);
  const qStr = query.toString();
  return buildSeriesPath(workspaceId, seriesId, `work${qStr ? `?${qStr}` : ''}`);
};

export const buildSeriesWorkBoardUrl = buildWorkBoardUrl;

export type ProductionTab =
  'pre' | 'script' | 'pipeline' | 'grid' | 'read' | 'postproduction' | 'languages';

export const buildChapterProductionUrl = (
  workspaceId: string,
  seriesId: string,
  params?: {
    chapterId?: string;
    tab?: ProductionTab | string;
    page?: number | string;
    lang?: string;
    stage?: string;
  },
): string => {
  const query = new URLSearchParams();
  if (params?.chapterId) query.set('chapter', params.chapterId);
  if (params?.tab) query.set('tab', params.tab);
  if (params?.page !== undefined && params?.page !== null) query.set('page', String(params.page));
  if (params?.lang) query.set('lang', params.lang);
  if (params?.stage) query.set('stage', params.stage);
  const qStr = query.toString();
  return buildSeriesPath(workspaceId, seriesId, `production${qStr ? `?${qStr}` : ''}`);
};

export const buildProductionWorkspaceUrl = (
  workspaceId: string,
  seriesId: string,
  params?: {
    chapterId?: string;
    tab?: 'progress' | 'chapters' | 'crew';
  },
): string => {
  const query = new URLSearchParams();
  if (params?.chapterId) query.set('chapterId', params.chapterId);
  if (params?.tab) query.set('tab', params.tab);
  const qStr = query.toString();
  return buildSeriesPath(workspaceId, seriesId, `workspace${qStr ? `?${qStr}` : ''}`);
};

export const buildChapterReaderUrl = (
  workspaceId: string,
  seriesId: string,
  chapterId: string,
): string =>
  buildSeriesPath(workspaceId, seriesId, `chapters/${encodeURIComponent(chapterId)}/reader`);

export type StudioReaderRole = 'writer' | 'editor' | 'producer';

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
  const qStr = query.toString();
  return buildSeriesPath(workspaceId, seriesId, `read${qStr ? `?${qStr}` : ''}`);
};

export const buildSeriesExportUrl = (
  workspaceId: string,
  seriesId: string,
  chapterId?: string,
): string => {
  const query = new URLSearchParams();
  if (chapterId) query.set('chapterId', chapterId);
  const qStr = query.toString();
  return buildSeriesPath(workspaceId, seriesId, `export${qStr ? `?${qStr}` : ''}`);
};

export const buildScriptReviewUrl = (
  workspaceId: string,
  seriesId: string,
  chapterId: string,
): string => {
  return buildSeriesPath(
    workspaceId,
    seriesId,
    `chapters/${encodeURIComponent(chapterId)}/script/review`,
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

export const buildAdminUrl = (tab?: string): string => {
  if (!tab || tab === 'dashboard') return '/admin';
  return `/admin?tab=${encodeURIComponent(tab)}`;
};

export const buildChapterManagementUrl = (
  workspaceId: string,
  seriesId: string,
  chapterId?: string,
): string => {
  const query = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : '';
  return buildSeriesPath(workspaceId, seriesId, `chapters${query}`);
};

export const buildBibleUrl = (workspaceId: string, seriesId: string, search?: string): string => {
  return buildSeriesPath(
    workspaceId,
    seriesId,
    search ? `bible?search=${encodeURIComponent(search)}` : 'bible',
  );
};

export const buildSeriesBibleEntityUrl = (
  workspaceId: string,
  seriesId: string,
  params: {
    tab?: 'all' | 'characters' | 'locations' | 'terminology' | 'style' | 'review' | string;
    entityId?: string;
  },
): string => {
  const query = new URLSearchParams();
  if (params.tab) {
    const validTabs = ['all', 'characters', 'locations', 'terminology', 'style', 'review'];
    const cleanTab = params.tab.toLowerCase();
    if (validTabs.includes(cleanTab)) {
      query.set('tab', cleanTab);
    }
  }
  if (params.entityId) {
    query.set('entityId', params.entityId);
  }
  const qStr = query.toString();
  return buildSeriesPath(workspaceId, seriesId, `bible${qStr ? `?${qStr}` : ''}`);
};
