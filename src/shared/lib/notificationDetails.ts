import type { MyWorkStudioDto, NotificationDto } from '@/types';

/** Mức ưu tiên hiển thị ở Trung tâm thông báo: việc phải xử lý ngay lên trước, tin cập nhật xuống cuối. */
export type NotificationPriority = 'urgent' | 'action' | 'info';

export const PRIORITY_ORDER: NotificationPriority[] = ['urgent', 'action', 'info'];

const DAY_MS = 24 * 60 * 60 * 1000;

/** Số ngày lịch từ hôm nay tới hạn (âm = đã quá hạn). */
export function daysUntil(due: string, now = new Date()): number {
  const startOf = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
  // "YYYY-MM-DD" là ngày lịch, không phải nửa đêm UTC; đọc theo giờ địa phương để không lệch 1 ngày.
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(due);
  const dueDate = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(due);
  return Math.round((startOf(dueDate) - startOf(now)) / DAY_MS);
}

const URGENT_TYPES = new Set([
  'AssignmentOverdue',
  'ChangeRequestOverdue',
  'AssignmentChangesRequested',
  'ChangeRequestReopened',
  'ChangeRequestObjected',
  'ChapterReopened',
  'BibleConceptReworkRequested',
  'ReworkLoopWarning',
  'BibleChangeAffectsChapters',
]);

const ACTION_TYPES = new Set([
  'AssignmentAssigned',
  'AssignmentReady',
  'AssignmentDueSoon',
  'ChangeRequestDueSoon',
  'AssignmentSubmitted',
  'AssignmentUpdated',
  'BibleConceptSubmitted',
  'BibleDesignAssigned',
  'ChapterReadyForPublication',
  'AiImageQuotaWarning',
]);

/** Chi tiết việc gắn với thông báo, lấy từ "Việc của tôi" (GET /api/me/work). */
export interface NotificationWorkDetail {
  workspaceId: string;
  workspaceName: string;
  seriesId: string;
  seriesTitle: string;
  chapterId: string;
  chapterNumber: number;
  chapterTitle?: string | null;
  stageName?: string | null;
  pageNumbers: number[];
  dueDate?: string | null;
  isOverdue: boolean;
  brief?: string | null;
  /** Nhận xét lần duyệt gần nhất (yêu cầu sửa). */
  feedback?: string | null;
  /** Ô đang chờ tôi duyệt: người/lần nộp. */
  submittedAt?: string | null;
}

export interface NotificationWorkIndex {
  byTask: Map<string, NotificationWorkDetail>;
  byChapterStage: Map<string, NotificationWorkDetail>;
  byChapter: Map<string, NotificationWorkDetail>;
}

const chapterStageKey = (chapterId: string, stageId: string) => `${chapterId}|${stageId}`;

/** Lập chỉ mục việc của tôi theo id ô việc, chương+công đoạn và chương để ghép với thông báo. */
export function buildNotificationWorkIndex(studios: MyWorkStudioDto[]): NotificationWorkIndex {
  const index: NotificationWorkIndex = {
    byTask: new Map(),
    byChapterStage: new Map(),
    byChapter: new Map(),
  };
  for (const studio of studios) {
    for (const lot of studio.lots ?? []) {
      const pageNumbers = (lot.tasks ?? [])
        .map((task) => task.pageNumber)
        .filter((n): n is number => typeof n === 'number')
        .sort((a, b) => a - b);
      const feedback =
        (lot.tasks ?? []).map((task) => task.lastDecisionComment?.trim()).find(Boolean) ?? null;
      const detail: NotificationWorkDetail = {
        workspaceId: studio.workspaceId,
        workspaceName: studio.workspaceName,
        seriesId: lot.seriesId,
        seriesTitle: lot.seriesTitle,
        chapterId: lot.chapterId,
        chapterNumber: lot.chapterNumber,
        chapterTitle: lot.chapterTitle,
        stageName: lot.stageName,
        pageNumbers,
        dueDate: lot.dueDate,
        isOverdue: lot.isOverdue,
        brief: lot.brief,
        feedback,
      };
      index.byTask.set(lot.id, detail);
      for (const task of lot.tasks ?? []) {
        index.byTask.set(task.id, {
          ...detail,
          pageNumbers: typeof task.pageNumber === 'number' ? [task.pageNumber] : pageNumbers,
          feedback: task.lastDecisionComment?.trim() || detail.feedback,
        });
      }
      index.byChapterStage.set(chapterStageKey(lot.chapterId, lot.pipelineStageId), detail);
      if (!index.byChapter.has(lot.chapterId)) index.byChapter.set(lot.chapterId, detail);
    }
    for (const item of studio.reviewQueue ?? []) {
      const detail: NotificationWorkDetail = {
        workspaceId: studio.workspaceId,
        workspaceName: studio.workspaceName,
        seriesId: item.seriesId,
        seriesTitle: item.seriesTitle,
        chapterId: item.chapterId,
        chapterNumber: item.chapterNumber,
        chapterTitle: item.chapterTitle,
        stageName: item.stageName,
        pageNumbers: typeof item.pageNumber === 'number' ? [item.pageNumber] : [],
        isOverdue: false,
        submittedAt: item.submittedAt,
      };
      index.byTask.set(item.taskId, detail);
      const key = chapterStageKey(item.chapterId, item.pipelineStageId);
      if (!index.byChapterStage.has(key)) index.byChapterStage.set(key, detail);
      if (!index.byChapter.has(item.chapterId)) index.byChapter.set(item.chapterId, detail);
    }
  }
  return index;
}

/** Việc cụ thể nhất khớp với thông báo: theo ô việc, rồi chương+công đoạn, rồi chương. */
export function findNotificationWork(
  n: NotificationDto,
  index: NotificationWorkIndex,
): NotificationWorkDetail | undefined {
  return (
    (n.assignmentId ? index.byTask.get(n.assignmentId) : undefined) ??
    (n.chapterId && n.stageId
      ? index.byChapterStage.get(chapterStageKey(n.chapterId, n.stageId))
      : undefined) ??
    (n.chapterId ? index.byChapter.get(n.chapterId) : undefined)
  );
}

export function notificationPriority(
  n: NotificationDto,
  work?: Pick<NotificationWorkDetail, 'isOverdue'>,
): NotificationPriority {
  const type = String(n.type);
  if (URGENT_TYPES.has(type) || work?.isOverdue) return 'urgent';
  if (ACTION_TYPES.has(type)) return 'action';
  return 'info';
}

export interface PrioritizedNotification {
  notification: NotificationDto;
  priority: NotificationPriority;
  work?: NotificationWorkDetail;
  /** Việc của thông báo đã xong (BE tính): hiện "Hoàn thành" và xếp xuống cuối danh sách. */
  completed: boolean;
}

const dueTime = (item: PrioritizedNotification) =>
  item.work?.dueDate ? Date.parse(item.work.dueDate) : Number.POSITIVE_INFINITY;

/**
 * Việc đã hoàn thành xuống cuối; còn lại xếp theo ưu tiên: khẩn → cần làm → cập nhật; trong cùng mức thì chưa đọc trước,
 * hạn gần nhất trước, rồi mới nhất trước.
 */
export function prioritizeNotifications(
  notifications: NotificationDto[],
  index: NotificationWorkIndex,
): PrioritizedNotification[] {
  return notifications
    .map((notification) => {
      const work = findNotificationWork(notification, index);
      return {
        notification,
        work,
        priority: notificationPriority(notification, work),
        completed: Boolean(notification.isCompleted),
      };
    })
    .sort(
      (a, b) =>
        Number(a.completed) - Number(b.completed) ||
        PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority) ||
        Number(Boolean(a.notification.readAt)) - Number(Boolean(b.notification.readAt)) ||
        dueTime(a) - dueTime(b) ||
        Date.parse(b.notification.createdAt) - Date.parse(a.notification.createdAt),
    );
}
