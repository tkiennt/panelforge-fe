import type { StageTaskDto } from '@/types';

/** Ô đang Giao / Cần sửa phải được bắt đầu (InProgress) trước khi nộp. */
export const needsStartBeforeSubmit = (cell: Pick<StageTaskDto, 'status' | 'isStartable'>) =>
  (cell.status === 'Assigned' || cell.status === 'ReworkRequired') && Boolean(cell.isStartable);

/** Ô chưa bắt đầu được vì công đoạn trước của trang chưa được duyệt (backend trả isStartable = false). */
export const isWaitingForPreviousStage = (cell: Pick<StageTaskDto, 'status' | 'isStartable'>) =>
  (cell.status === 'Assigned' || cell.status === 'ReworkRequired') && cell.isStartable === false;

interface ErrorPayload {
  message?: string;
  error?: string;
}

interface StageTaskErrorShape {
  status?: number;
  code?: string;
  message?: string;
  data?: ErrorPayload;
  response?: { status?: number; data?: ErrorPayload };
}

export interface StageTaskErrorInfo {
  status?: number;
  message?: string;
  /** Lỗi nghiệp vụ backend trả về (400/403/409 hoặc "Trang n: …") — hiện nguyên văn. */
  isRuleViolation: boolean;
}

/** Đọc lỗi khi bắt đầu / nộp / rút ô lưới, dùng chung cho bàn vẽ Artist và bàn chữ Letterer. */
export function readStageTaskError(err: unknown): StageTaskErrorInfo {
  const e = (typeof err === 'object' && err !== null ? err : {}) as StageTaskErrorShape;
  const message =
    e.response?.data?.message || e.response?.data?.error || e.data?.message || e.data?.error;
  const resolved = message || e.message;
  const status = e.status || e.response?.status;
  const isRuleViolation =
    status === 409 ||
    status === 403 ||
    status === 400 ||
    e.code === 'CONFLICT' ||
    e.code === 'FORBIDDEN' ||
    /^Trang\s+\d+\s*:/i.test(resolved || '');
  return { status, message: resolved, isRuleViolation };
}
