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
