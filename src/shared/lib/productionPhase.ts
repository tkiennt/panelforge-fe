import type { ChapterReviewStatsDto } from '@/types/pipeline';

export type ProductionPhase = 'pre' | 'in' | 'post';

/**
 * Kiểm tra xem chương InProduction đã đủ điều kiện chốt chương (Gate 3 / Sign-off) chưa:
 * 100% ô việc đã duyệt, không còn phiếu sửa mở/chờ xác minh, không lỗi chặn, không có trang đang/chờ duyệt.
 */
export const isReadyForSignOff = (row: ChapterReviewStatsDto): boolean => {
  const total = row.tasksTotal ?? 0;
  const approved = row.tasksApproved ?? 0;
  return (
    row.status === 'InProduction' &&
    total > 0 &&
    approved === total &&
    (row.openChangeRequests ?? 0) === 0 &&
    (row.resolvedChangeRequests ?? 0) === 0 &&
    (row.blockingFindings ?? 0) === 0 &&
    (row.waitingReview ?? 0) === 0 &&
    (row.inReview ?? 0) === 0
  );
};

/**
 * Xác định giai đoạn sản xuất của chương:
 * - 'pre': PreProduction
 * - 'post': ChapterApproved, HandedOffAndPublished, hoặc InProduction đã đủ điều kiện chốt (ready)
 * - 'in': các trạng thái còn lại (InProduction đang tiến hành)
 */
export const chapterPhase = (row: ChapterReviewStatsDto): ProductionPhase => {
  if (row.status === 'PreProduction') {
    return 'pre';
  }
  if (
    row.status === 'ChapterApproved' ||
    row.status === 'HandedOffAndPublished' ||
    isReadyForSignOff(row)
  ) {
    return 'post';
  }
  return 'in';
};

// Aliases tương thích ngược
export const isReadyForChapterApproval = isReadyForSignOff;
export const phaseOf = chapterPhase;

export type ChapterProductionPhase =
  'preProduction' | 'production' | 'postProduction' | 'published';

/**
 * Ánh xạ ChapterStatus hoặc ChapterReviewStatsDto sang 4 giai đoạn chương Dashboard:
 * - 'PreProduction' -> 'preProduction'
 * - 'InProduction' -> 'production'
 * - 'ChapterApproved' -> 'postProduction'
 * - 'HandedOffAndPublished' -> 'published'
 */
export const chapterStatusToPhase = (
  statusOrRow?: string | { status?: string | null; isHandedOff?: boolean | null } | null,
): ChapterProductionPhase => {
  if (typeof statusOrRow === 'object' && statusOrRow !== null && statusOrRow.isHandedOff) {
    return 'published';
  }
  const status =
    typeof statusOrRow === 'object' && statusOrRow !== null ? statusOrRow.status : statusOrRow;

  switch (status) {
    case 'PreProduction':
      return 'preProduction';
    case 'InProduction':
      return 'production';
    case 'ChapterApproved':
      return 'postProduction';
    case 'HandedOffAndPublished':
      return 'published';
    default:
      return 'preProduction';
  }
};
