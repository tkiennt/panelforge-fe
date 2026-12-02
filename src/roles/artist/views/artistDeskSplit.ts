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

export const ASPECT_RATIO_WARNING_TOLERANCE = 0.02;
export const ASPECT_RATIO_CONFIRM_TOLERANCE = 0.05;

/**
 * Tính mức chênh lệch tỉ lệ rộng/cao (0..∞) giữa ảnh tải lên và trang đích.
 */
export function getAspectRatioDiff(
  imageWidth: number,
  imageHeight: number,
  targetWidth: number,
  targetHeight: number,
): number {
  if (!imageWidth || !imageHeight || !targetWidth || !targetHeight) return 0;
  const imageRatio = imageWidth / imageHeight;
  const targetRatio = targetWidth / targetHeight;
  return Math.abs(imageRatio - targetRatio) / targetRatio;
}

/**
 * So sánh tỉ lệ rộng/cao của ảnh tải lên với tỉ lệ chuẩn của trang.
 * Mặc định trả về true nếu tỉ lệ lệch > 2% (0.02).
 */
export function isAspectRatioMismatched(
  imageWidth: number,
  imageHeight: number,
  targetWidth: number,
  targetHeight: number,
  tolerance = ASPECT_RATIO_WARNING_TOLERANCE,
): boolean {
  return getAspectRatioDiff(imageWidth, imageHeight, targetWidth, targetHeight) > tolerance;
}

/**
 * Kiểm tra xem số lượng khung có thay đổi sau khi tách lại không.
 * Chỉ cảnh báo khi trang đã có khung trước đó (oldCount > 0) và số khung mới khác số cũ.
 */
export function hasPanelCountChanged(oldCount: number, newCount: number): boolean {
  return oldCount > 0 && oldCount !== newCount;
}

export interface PreflightArtworkItem {
  panelId: string;
  panelNumber: number;
  imageUrl: string;
  fileName: string;
}

export interface PreflightArtworkFailure {
  panelId: string;
  panelNumber: number;
  reason: 'fetch-failed' | 'empty' | 'oversized';
  sizeBytes?: number;
}

export interface PreflightArtworkResult {
  ok: boolean;
  filesByPanelId: Map<string, File>;
  failures: PreflightArtworkFailure[];
}

/**
 * Tiền kiểm toàn bộ ảnh chờ tải lên (pendingUpload) trước khi gọi API thay thế bố cục trang.
 * Đọc thử blob và kiểm tra `0 < size <= maxBytes` để bảo toàn bố cục cũ nếu có file hỏng/quá nặng.
 */
export async function preflightPanelArtworkBlobs(
  items: PreflightArtworkItem[],
  maxBytes: number,
  fetchBlob: (url: string) => Promise<Blob> = async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.blob();
  },
): Promise<PreflightArtworkResult> {
  const filesByPanelId = new Map<string, File>();
  const failures: PreflightArtworkFailure[] = [];

  for (const item of items) {
    let blob: Blob;
    try {
      blob = await fetchBlob(item.imageUrl);
    } catch {
      failures.push({
        panelId: item.panelId,
        panelNumber: item.panelNumber,
        reason: 'fetch-failed',
      });
      continue;
    }

    if (!blob || blob.size <= 0) {
      failures.push({
        panelId: item.panelId,
        panelNumber: item.panelNumber,
        reason: 'empty',
        sizeBytes: blob?.size ?? 0,
      });
      continue;
    }

    if (blob.size > maxBytes) {
      failures.push({
        panelId: item.panelId,
        panelNumber: item.panelNumber,
        reason: 'oversized',
        sizeBytes: blob.size,
      });
      continue;
    }

    filesByPanelId.set(
      item.panelId,
      new File([blob], item.fileName, { type: blob.type || 'image/png' }),
    );
  }

  return {
    ok: failures.length === 0,
    filesByPanelId,
    failures,
  };
}
