import type { WorkspaceDto } from '@/types';

/** Phần việc đủ để hiển thị một dòng "Việc của bạn" (lô Task Grid hoặc ô chờ duyệt, UIQ-11q). */
export interface TodayTaskItem {
  id: string;
  stageName: string;
  seriesTitle: string;
  chapterNumber: number;
  /** "Cả chương" | "Trang 2–4" */
  scopeLabel?: string | null;
  dueDate?: string | null;
  brief?: string | null;
  seriesId?: string;
  chapterId?: string;
  href?: string;
  reworkCount?: number;
  startableCount?: number;
  outdatedCount?: number;
  pageCount?: number;
  note?: string | null;
  isUrgent?: boolean;
}

/** Một việc chưa xong của người dùng, kèm studio chứa nó (dải "Việc của bạn" ở /workspaces). */
export interface TodayTask {
  workspace: WorkspaceDto;
  assignment: TodayTaskItem;
}

const DAY = 86400000;

/** Sắp theo độ khẩn cấp (cần sửa / quá hạn / đầu vào đổi) rồi đến hạn gần nhất. */
export const sortByDue = (tasks: TodayTask[]): TodayTask[] =>
  [...tasks].sort((a, b) => {
    const ua = Number(Boolean(a.assignment.isUrgent));
    const ub = Number(Boolean(b.assignment.isUrgent));
    if (ua !== ub) return ub - ua;
    const da = a.assignment.dueDate ? new Date(a.assignment.dueDate).getTime() : Infinity;
    const db = b.assignment.dueDate ? new Date(b.assignment.dueDate).getTime() : Infinity;
    return da - db;
  });

/** Màu hạn theo DESIGN_RULES §1.5: quá hạn = đỏ, còn ≤ 2 ngày = hổ phách, còn lại = trung tính. */
export const dueTone = (dueDate: string | null | undefined, now: number) => {
  if (!dueDate) return 'none' as const;
  const left = new Date(dueDate).getTime() - now;
  if (left < 0) return 'overdue' as const;
  if (left <= 2 * DAY) return 'soon' as const;
  return 'later' as const;
};
