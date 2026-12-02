import type { StageTaskDto } from '@/types/pipeline';

/**
 * ASG-11: nhóm ô theo khả năng đổi người.
 * - free: chưa bắt đầu (Unassigned/Assigned), đổi người ngay.
 * - handover: đang làm dở (InProgress/ReworkRequired), chuyển qua bàn giao (lý do + cách tiếp nhận).
 * - locked: đã nộp, đang duyệt, đã duyệt, đã huỷ hoặc đầu vào lỗi thời; lockReason là khoá i18n giải thích.
 */
export type HandoverGroup = 'free' | 'handover' | 'locked';

export interface HandoverInfo {
  group: HandoverGroup;
  lockReason?: 'outdated' | 'submitted' | 'approved' | 'cancelled';
}

export const handoverInfo = (
  task: Pick<StageTaskDto, 'status' | 'isInputOutdated'>,
): HandoverInfo => {
  if (task.status === 'Cancelled') return { group: 'locked', lockReason: 'cancelled' };
  if (task.isInputOutdated) return { group: 'locked', lockReason: 'outdated' };
  if (task.status === 'Submitted' || task.status === 'UnderReview')
    return { group: 'locked', lockReason: 'submitted' };
  if (task.status === 'Approved') return { group: 'locked', lockReason: 'approved' };
  if (task.status === 'InProgress' || task.status === 'ReworkRequired')
    return { group: 'handover' };
  return { group: 'free' };
};

const DAY_MS = 86_400_000;

/**
 * ASG-11: màu hoạt động của ô đang làm. Xanh = có hoạt động trong 24 giờ; vàng = im 1–3 ngày;
 * đỏ = im quá 3 ngày hoặc đã quá hạn. Ô không đang làm thì không tô.
 */
export type ActivityTone = 'green' | 'yellow' | 'red';

export const activityTone = (
  task: Pick<StageTaskDto, 'status' | 'lastActivityAt' | 'startedAt'>,
  dueDate: string | null | undefined,
  now: Date,
): ActivityTone | null => {
  if (task.status !== 'InProgress' && task.status !== 'ReworkRequired') return null;
  if (dueDate && Date.parse(dueDate) < now.getTime()) return 'red';
  const last = task.lastActivityAt ?? task.startedAt;
  if (!last) return null;
  const idle = now.getTime() - Date.parse(last);
  if (idle <= DAY_MS) return 'green';
  if (idle <= 3 * DAY_MS) return 'yellow';
  return 'red';
};

/** ASG-12: ô đang Cần sửa tính quá hạn theo hạn sửa (nếu có), không theo hạn lô. */
export const effectiveDue = (
  task: Pick<StageTaskDto, 'status' | 'reworkDueDate'>,
  lotDue: string | null | undefined,
): string | null => (task.status === 'ReworkRequired' && task.reworkDueDate) || lotDue || null;

/** ASG-12: hạn sửa gợi ý (mặc định sau 2 ngày), dạng yyyy-mm-dd theo giờ máy cho ô nhập ngày. */
export const suggestReworkDue = (now: Date, days = 2): string => {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Tick cả cột khi đổi người: bỏ ô khoá, báo số ô đã bỏ qua. */
export const pickMovableCells = <T extends Pick<StageTaskDto, 'id' | 'status' | 'isInputOutdated'>>(
  tasks: T[],
): { ids: string[]; skipped: number } => {
  const ids = tasks.filter((t) => handoverInfo(t).group !== 'locked').map((t) => t.id);
  return { ids, skipped: tasks.length - ids.length };
};
