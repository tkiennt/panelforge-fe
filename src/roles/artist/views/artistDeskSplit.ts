/**
 * artistDeskSplit.ts - Logic thuần hỗ trợ tách khung tại bàn ArtistDeskView.
 */

/**
 * Kiểm tra kết quả nhận diện khung có hợp lệ để áp dụng không.
 * 0 khung -> không áp dụng (giữ nguyên bố cục trang, không gọi cắt ảnh).
 */
export function canApplyDetectedPanels(panels: Array<unknown>): boolean {
  return Array.isArray(panels) && panels.length > 0;
}

/**
 * So sánh tỉ lệ rộng/cao của ảnh tải lên với tỉ lệ chuẩn của trang.
 * Trả về true nếu tỉ lệ lệch > 2% (0.02).
 */
export function isAspectRatioMismatched(
  imageWidth: number,
  imageHeight: number,
  targetWidth: number,
  targetHeight: number,
): boolean {
  if (!imageWidth || !imageHeight || !targetWidth || !targetHeight) return false;
  const imageRatio = imageWidth / imageHeight;
  const targetRatio = targetWidth / targetHeight;
  const diffRatio = Math.abs(imageRatio - targetRatio) / targetRatio;
  return diffRatio > 0.02;
}

/**
 * Kiểm tra xem số lượng khung có thay đổi sau khi tách lại không.
 * Chỉ cảnh báo khi trang đã có khung trước đó (oldCount > 0) và số khung mới khác số cũ.
 */
export function hasPanelCountChanged(oldCount: number, newCount: number): boolean {
  return oldCount > 0 && oldCount !== newCount;
}
