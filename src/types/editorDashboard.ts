/**
 * Đặc tả DTO và mô hình hàng đợi duyệt Editor [C1 GET /api/workspaces/{id}/editor-dashboard]
 * Khớp EDITOR_SCREENS_DETAIL.md §1.3 và §6.
 */

export type EditorQueueKind =
  'Bible' | 'Script' | 'Layout' | 'Page' | 'Resubmitted' | 'Dispute' | 'Translation';

export type EditorQueuePhase = 'PreProduction' | 'Production' | 'Translation';

export type EditorQueueScreen = 'E05' | 'E08' | 'E11' | 'E12';

export interface EditorQueueTarget {
  screen: EditorQueueScreen;
  chapterId?: string;
  page?: number;
  lang?: string;
  entryId?: string;
  revisionId?: string;
  taskId?: string;
  /** Ô lưới V3 mở màn duyệt cuộn dọc lọc theo công đoạn; assignment V2 mở màn duyệt theo assignment. */
  source?: 'grid' | 'assignment';
  stageId?: string | null;
  assignmentId?: string;
}

export interface EditorQueueItem {
  id?: string;
  kind: EditorQueueKind;
  phase: EditorQueuePhase;
  seriesId: string;
  seriesTitle?: string | null;
  chapterId?: string;
  chapterNumber?: number;
  chapterTitle?: string | null;
  title?: string;
  subtitle?: string;
  pageNumbers?: number[];
  pageCount?: number;
  stageName?: string | null;
  stageSlug?: string | null;
  pipelineStageId?: string | null;
  entryName?: string | null;
  entryCode?: string | null;
  category?: string | null;
  language?: string | null;
  disputeReason?: string | null;
  feedbackText?: string | null;
  fromUserId?: string | null;
  fromUserName?: string | null;
  heldByName?: string | null;
  /** Người đang giữ mục để duyệt; chỉ hiện "đang duyệt" khi khác người dùng hiện tại. */
  heldByUserId?: string | null;
  /** Mục "Đang chờ người khác": yêu cầu sửa do bạn tạo còn mở. */
  waitingReason?: 'changeRequestOpen' | null;
  /** Ô lưới V3 gộp trong mục (để đối chiếu yêu cầu sửa theo stageTaskId). */
  taskIds?: string[];
  /** Mục lưới có ô vừa nộp lại sau yêu cầu sửa của bạn. */
  isResubmission?: boolean;
  waitingSince: string | null; // UTC ISO 8601 string or null
  target: EditorQueueTarget;
}

export type EditorQueueItemDto = EditorQueueItem;

export interface EditorDashboardCountsByKind {
  bible: number;
  script: number;
  layout: number;
  page: number;
  resubmitted: number;
  dispute: number;
  translation: number;
  [key: string]: number;
}

export interface EditorDashboardSeriesCount {
  seriesId: string;
  count: number;
}

export interface EditorDashboardChapterCount {
  chapterId: string;
  count: number;
}

export interface EditorProcessedByDay {
  date: string; // "yyyy-MM-dd"
  approved: number;
  changesRequested: number;
}

export interface EditorDashboardErrors {
  series?: unknown;
  taskGrid?: unknown;
  bible?: unknown;
  chapters?: unknown;
  v2Queue?: unknown;
  pending?: unknown;
  pipeline?: unknown;
  members?: unknown;
  [source: string]: unknown;
}

export interface EditorDashboard {
  queue: EditorQueueItem[];
  waitingOnOthers: EditorQueueItem[];
  /** Ô lưới do Editor khác đang giữ (không tính vào số đếm). */
  heldByOthers?: EditorQueueItem[];
  countsByKind: EditorDashboardCountsByKind;
  queueCountsBySeries: EditorDashboardSeriesCount[];
  queueCountsByChapter: EditorDashboardChapterCount[];
  countsBySeries: Record<string, number>;
  countsByChapter: Record<string, number>;
  openChangeRequests: number | null;
  resubmittedCount: number | null;
  disputedCount: number | null;
  avgReviewHours: number | null;
  avgReviewHoursPrevWeek: number | null;
  processedByDay: EditorProcessedByDay[] | null;
  errors: EditorDashboardErrors;
  /** Series mà người dùng làm Editor (nguồn cho review-stats từng series). */
  editorSeries?: Array<{ id: string; title: string }>;
  /** Tên thành viên studio theo userId. */
  memberNames?: Record<string, string>;
}

export type EditorDashboardDto = EditorDashboard;
