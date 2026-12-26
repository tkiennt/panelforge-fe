import type { StatusTextTone } from '@/shared/ui/dashboard/StatusText';

export const taskStatusTone = (status: unknown): StatusTextTone => {
  switch (String(status)) {
    case 'Submitted':
    case 'UnderReview':
      return 'todo';
    case 'Approved':
      return 'done';
    case 'ReworkRequired':
      return 'rework';
    default:
      return 'waiting';
  }
};

/** Phiếu sửa: Open là người làm phải sửa, Resolved là đến lượt Editor xác minh. */
export const changeRequestTone = (status: unknown): StatusTextTone => {
  switch (String(status)) {
    case 'Open':
      return 'rework';
    case 'Resolved':
      return 'todo';
    case 'Verified':
      return 'done';
    default:
      return 'waiting';
  }
};

export const findingTone = (severity: unknown): StatusTextTone =>
  String(severity) === 'Info' ? 'waiting' : 'todo';
