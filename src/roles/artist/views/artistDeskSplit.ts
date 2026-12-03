/**
 * artistDeskSplit.ts - Logic thuần hỗ trợ tách khung tại bàn ArtistDeskView.
 */
import type { PanelSplitResult } from '@/types/pipeline';
import type { DetectedPanelBox, ReadingDirection } from '../lib/panelDetection';
import { polygonToCorners } from '../utils/splitDraft';

export type RecutStrategy = 'crop-existing-panels' | 'backend-opencv';

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const round4 = (value: number) => Number(value.toFixed(4));

/**
 * Chuẩn hoá hướng đọc của series/chapter sang 'rtl' | 'ltr' | 'vertical' cho bộ tách khung.
 */
export function resolveArtistReadingDirection(
  readingDirection?: string | number | null,
  seriesFormat?: string | null,
): ReadingDirection {
  if (readingDirection === 2 || readingDirection === '2') return 'vertical';
  if (readingDirection === 1 || readingDirection === '1') return 'ltr';
  if (readingDirection === 0 || readingDirection === '0') return 'rtl';
  if (typeof readingDirection === 'string') {
    const normalized = readingDirection.trim().toLowerCase();
    if (normalized === 'vertical' || normalized === 'webtoon') return 'vertical';
    if (normalized === 'lefttoright' || normalized === 'ltr') return 'ltr';
    if (normalized === 'righttoleft' || normalized === 'rtl') return 'rtl';
  }
  if (typeof seriesFormat === 'string' && seriesFormat.toLowerCase().includes('webtoon')) {
    return 'vertical';
  }
  return 'rtl';
}

/**
 * Chỉ fallback sang Backend OpenCV khi tách trình duyệt trả <= 1 khung trên trang đã lưu GUID.
 */
export function shouldFallbackToBackendSplit(
  fePanelCount: number,
  isPersistedPage: boolean,
): boolean {
  return fePanelCount <= 1 && isPersistedPage;
}

/**
 * Chỉ thay thế kết quả Tầng 1 khi Backend OpenCV tách được nhiều khung hơn.
 */
export function shouldUseBackendSplitResult(fePanelCount: number, bePanelCount: number): boolean {
  return bePanelCount > fePanelCount;
}

/**
 * Định tuyến hành vi nút "Cắt lại":
 * - Ink/Color hoặc Pencil đã chỉnh tay bố cục -> cắt lại trực tiếp theo khung hiện có.
 * - Pencil chưa chỉnh tay -> gọi Backend OpenCV để tách lại viền kín.
 */
export function resolveRecutStrategy(params: {
  isInkOrColorStage: boolean;
  manuallyEdited: boolean;
}): RecutStrategy {
  if (params.isInkOrColorStage || params.manuallyEdited) {
    return 'crop-existing-panels';
  }
  return 'backend-opencv';
}

/**
 * Quy đổi kết quả PanelSplitResult (pixel ảnh gốc + polygon) từ Backend về DetectedPanelBox[] chuẩn hoá 0..1.
 */
export function splitResultToDetectedPanels(result: PanelSplitResult): {
  panels: DetectedPanelBox[];
  imageWidth: number;
  imageHeight: number;
} {
  const imageWidth = Number(result.width) || 0;
  const imageHeight = Number(result.height) || 0;
  if (imageWidth <= 0 || imageHeight <= 0 || !Array.isArray(result.panels)) {
    return { panels: [], imageWidth, imageHeight };
  }

  const ordered = [...result.panels].sort((a, b) => a.order - b.order);
  const panels: DetectedPanelBox[] = [];
  for (const item of ordered) {
    if (!Array.isArray(item.bbox) || item.bbox.length < 4) continue;
    const [bx, by, bw, bh] = item.bbox;
    if (bw <= 0 || bh <= 0) continue;

    const x1 = clamp01(bx / imageWidth);
    const y1 = clamp01(by / imageHeight);
    const x2 = clamp01((bx + bw) / imageWidth);
    const y2 = clamp01((by + bh) / imageHeight);
    const nw = Math.max(0, x2 - x1);
    const nh = Math.max(0, y2 - y1);
    if (nw <= 0 || nh <= 0) continue;

    const index = panels.length + 1;
    panels.push({
      panelNumber: index,
      readingOrder: index,
      x: round4(x1),
      y: round4(y1),
      w: round4(nw),
      h: round4(nh),
      corners: polygonToCorners(item.polygon, item.bbox),
      borderless: false,
    });
  }

  return { panels, imageWidth, imageHeight };
}

function inferImageMimeType(fileName?: string): string {
  const lower = (fileName || '').toLowerCase();
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'image/png';
}

/**
 * Tải Blob từ blob/object URL hiện có trên trình duyệt thành File để gửi sang API tách khung.
 */
export async function fetchSketchFile(
  imageUrl: string,
  fileName = 'page-sketch.png',
  fetchImpl: typeof fetch = fetch,
): Promise<File> {
  const res = await fetchImpl(imageUrl);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const blob = await res.blob();
  const type = blob.type || inferImageMimeType(fileName);
  return new File([blob], fileName, { type });
}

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
 * So sánh tỉ lệ ảnh tải riêng cho panel với kích thước khung theo đơn vị trang.
 */
export function isPanelImageAspectRatioMismatched(
  imageWidth: number,
  imageHeight: number,
  panelWidth: number,
  panelHeight: number,
): boolean {
  return isAspectRatioMismatched(
    imageWidth,
    imageHeight,
    panelWidth,
    panelHeight,
    ASPECT_RATIO_CONFIRM_TOLERANCE,
  );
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
