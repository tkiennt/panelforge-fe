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
}

export interface EditorQueueItem {
  id?: string;
  kind: EditorQueueKind;
  phase: EditorQueuePhase;
  seriesId: string;
  seriesTitle: string;
  chapterId?: string;
  chapterNumber?: number;
  title: string;
  subtitle?: string;
  pageNumbers?: number[];
  fromUserId?: string | null;
  fromUserName?: string | null;
  waitingSince: string; // UTC ISO 8601 string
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

export interface EditorDashboard {
  queue: EditorQueueItem[];
  waitingOnOthers: EditorQueueItem[];
  countsByKind: EditorDashboardCountsByKind;
  queueCountsBySeries: EditorDashboardSeriesCount[];
  queueCountsByChapter: EditorDashboardChapterCount[];
  countsBySeries: Record<string, number>;
  countsByChapter: Record<string, number>;
  openChangeRequests: number;
  resubmittedCount: number;
  disputedCount: number | null;
  avgReviewHours: number | null;
  avgReviewHoursPrevWeek: number | null;
  processedByDay: EditorProcessedByDay[];
}

export type EditorDashboardDto = EditorDashboard;
