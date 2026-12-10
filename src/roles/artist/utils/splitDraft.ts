// src/roles/artist/utils/splitDraft.ts
// Bản nháp rà soát kết quả POST /api/pages/{pageId}/split-artwork.
// Mọi toạ độ trong bản nháp là PIXEL ẢNH GỐC (đúng đơn vị Backend trả về); chỉ đổi sang toạ độ trang khi lưu.
import type { PanelSplitResult } from '@/types/pipeline';

export type DraftKind = 'panel' | 'bubble';

export interface DraftRegion {
  id: string;
  kind: DraftKind;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Chỉ cho bubble: id vùng panel chứa nó (null = không gắn panel nào). */
  panelId?: string | null;
  /** Cho bubble: true nếu là khung dẫn chuyện / caption chữ nhật (từ BE polygon / tỷ lệ contour). */
  isCaption?: boolean;
  /**
   * Chỉ cho panel cắt chéo: các đỉnh 0–1 trong hộp (x, y, w, h), cùng quy ước `corners` của boundingBox Panel.
   * Tương đối theo hộp nên kéo / co giãn hộp vẫn giữ đúng hình. undefined = khung chữ nhật.
   */
  corners?: { x: number; y: number }[];
}

/** Đa giác pixel ảnh → corners 0–1 trong bbox; trả undefined nếu đa giác thực chất là hình chữ nhật của bbox. */
export function polygonToCorners(
  poly: [number, number][] | null | undefined,
  [bx, by, bw, bh]: [number, number, number, number],
): { x: number; y: number }[] | undefined {
  if (!poly || poly.length < 3 || bw <= 0 || bh <= 0) return undefined;
  const corners = poly.map(([px, py]) => ({
    x: Math.min(1, Math.max(0, Number(((px - bx) / bw).toFixed(4)))),
    y: Math.min(1, Math.max(0, Number(((py - by) / bh).toFixed(4)))),
  }));
  // Mọi đỉnh sát một góc hộp (lệch ≤ 3%) → khung chữ nhật, không cần corners
  const nearBoxCorner = (c: { x: number; y: number }) =>
    (c.x <= 0.03 || c.x >= 0.97) && (c.y <= 0.03 || c.y >= 0.97);
  return corners.length === 4 && corners.every(nearBoxCorner) ? undefined : corners;
}

export interface SplitDraft {
  imageWidth: number;
  imageHeight: number;
  /** Panel theo thứ tự đọc (vị trí trong mảng = thứ tự). */
  panels: DraftRegion[];
  bubbles: DraftRegion[];
}

export const MIN_REGION_PX = 8;

let seq = 0;
const nextId = (kind: DraftKind) => `${kind}-${++seq}`;

/**
 * Nhận diện khung dẫn chuyện / caption chữ nhật dựa vào polygon và bounding box.
 * OpenCV splitter ở BE: caption chữ nhật là contour dạng khối đặc có tỷ lệ diện tích / bounding box >= 0.85
 * và xấp xỉ đa giác 4-6 đỉnh.
 */
export function isCaptionPolygon(
  poly?: [number, number][],
  bbox?: [number, number, number, number],
): boolean {
  if (!poly || poly.length < 3) return false;
  const w = bbox ? bbox[2] : 0;
  const h = bbox ? bbox[3] : 0;
  const boxArea = w * h;
  if (boxArea <= 0) return false;

  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    area += poly[i][0] * poly[j][1];
    area -= poly[j][0] * poly[i][1];
  }
  area = Math.abs(area) / 2;

  const ratio = area / boxArea;
  return ratio >= 0.85 && (poly.length <= 6 || Math.abs(ratio - 1) < 0.1);
}

export function draftFromSplitResult(result: PanelSplitResult): SplitDraft {
  const W = result.width;
  const H = result.height;
  const sorted = [...result.panels].sort((a, b) => a.order - b.order);
  const panels = sorted.map((p) =>
    clampRegion(
      {
        id: nextId('panel'),
        kind: 'panel' as const,
        ...bboxToRect(p.bbox),
        corners: polygonToCorners(p.polygon, p.bbox),
      },
      W,
      H,
    ),
  );
  const byOrder = new Map(sorted.map((p, i) => [p.order, panels[i].id]));
  const bubbles = result.bubbles.map((b) =>
    clampRegion(
      {
        id: nextId('bubble'),
        kind: 'bubble' as const,
        ...bboxToRect(b.bbox),
        panelId: byOrder.get(b.panelOrder) ?? null,
        isCaption: isCaptionPolygon(b.polygon, b.bbox),
      },
      W,
      H,
    ),
  );
  return { imageWidth: W, imageHeight: H, panels, bubbles };
}

const bboxToRect = ([x, y, w, h]: [number, number, number, number]) => ({ x, y, w, h });

/** Giữ vùng nằm trong ảnh và không nhỏ hơn MIN_REGION_PX. */
export function clampRegion<T extends DraftRegion>(
  r: T,
  imageWidth: number,
  imageHeight: number,
): T {
  const w = Math.min(Math.max(MIN_REGION_PX, Math.round(r.w)), imageWidth);
  const h = Math.min(Math.max(MIN_REGION_PX, Math.round(r.h)), imageHeight);
  const x = Math.min(Math.max(0, Math.round(r.x)), imageWidth - w);
  const y = Math.min(Math.max(0, Math.round(r.y)), imageHeight - h);
  return { ...r, x, y, w, h };
}

/** Vùng mới (bị bỏ sót) đặt giữa ảnh. */
export function newRegion(
  kind: DraftKind,
  imageWidth: number,
  imageHeight: number,
  isCaption = false,
): DraftRegion {
  const w = Math.round(imageWidth * (kind === 'panel' ? 0.3 : 0.2));
  const h = Math.round(imageHeight * (kind === 'panel' ? 0.2 : 0.08));
  return clampRegion(
    {
      id: nextId(kind),
      kind,
      x: (imageWidth - w) / 2,
      y: (imageHeight - h) / 2,
      w,
      h,
      panelId: null,
      isCaption: kind === 'bubble' ? isCaption : undefined,
    },
    imageWidth,
    imageHeight,
  );
}

/** Panel chứa tâm vùng (dùng để gợi ý liên kết bóng ↔ panel). */
export function panelAt(panels: DraftRegion[], r: DraftRegion): string | null {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  return (
    panels.find((p) => cx >= p.x && cx <= p.x + p.w && cy >= p.y && cy <= p.y + p.h)?.id ?? null
  );
}

export interface NormalizedBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Ảnh trang hiển thị `object-fit: contain` trong khung trang (pageWidth x pageHeight).
 * Đổi rect pixel ảnh → pixel trang, có tính phần viền trống khi tỉ lệ ảnh khác tỉ lệ trang.
 */
export function imageRectToPage(
  r: { x: number; y: number; w: number; h: number },
  imageWidth: number,
  imageHeight: number,
  pageWidth: number,
  pageHeight: number,
) {
  const s = Math.min(pageWidth / imageWidth, pageHeight / imageHeight);
  const offX = (pageWidth - imageWidth * s) / 2;
  const offY = (pageHeight - imageHeight * s) / 2;
  return { x: offX + r.x * s, y: offY + r.y * s, w: r.w * s, h: r.h * s };
}

/**
 * Phép biến đổi nghịch đảo chính xác của `imageRectToPage` (theo chuẩn `object-fit: contain`):
 * đổi rect pixel trang → pixel ảnh, kẹp an toàn trong `[0, imageWidth] × [0, imageHeight]`.
 */
export function pageRectToImage(
  r: { x: number; y: number; w: number; h: number },
  imageWidth: number,
  imageHeight: number,
  pageWidth: number,
  pageHeight: number,
) {
  if (imageWidth <= 0 || imageHeight <= 0 || pageWidth <= 0 || pageHeight <= 0) {
    return { x: 0, y: 0, w: 0, h: 0 };
  }
  const s = Math.min(pageWidth / imageWidth, pageHeight / imageHeight);
  const offX = (pageWidth - imageWidth * s) / 2;
  const offY = (pageHeight - imageHeight * s) / 2;
  const x1 = clamp((r.x - offX) / s, 0, imageWidth);
  const y1 = clamp((r.y - offY) / s, 0, imageHeight);
  const x2 = clamp((r.x + r.w - offX) / s, 0, imageWidth);
  const y2 = clamp((r.y + r.h - offY) / s, 0, imageHeight);
  return {
    x: x1,
    y: y1,
    w: Math.max(0, x2 - x1),
    h: Math.max(0, y2 - y1),
  };
}

/**
 * Quy đổi hộp chuẩn hoá `0..1` trên ảnh (`imageWidth × imageHeight`) sang
 * hộp chuẩn hoá `0..1` trên trang (`pageWidth × pageHeight`) theo `object-fit: contain`.
 */
export function imageNormalizedBoxToPage(
  box: NormalizedBox,
  imageWidth: number,
  imageHeight: number,
  pageWidth: number,
  pageHeight: number,
): NormalizedBox {
  const bx1 = clamp(box.x, 0, 1);
  const by1 = clamp(box.y, 0, 1);
  const bx2 = clamp(box.x + Math.max(0, box.w), 0, 1);
  const by2 = clamp(box.y + Math.max(0, box.h), 0, 1);
  const bw = Math.max(0, bx2 - bx1);
  const bh = Math.max(0, by2 - by1);

  if (imageWidth <= 0 || imageHeight <= 0 || pageWidth <= 0 || pageHeight <= 0) {
    return { x: bx1, y: by1, w: bw, h: bh };
  }

  const pageRect = imageRectToPage(
    {
      x: bx1 * imageWidth,
      y: by1 * imageHeight,
      w: bw * imageWidth,
      h: bh * imageHeight,
    },
    imageWidth,
    imageHeight,
    pageWidth,
    pageHeight,
  );
  const px1 = clamp(pageRect.x / pageWidth, 0, 1);
  const py1 = clamp(pageRect.y / pageHeight, 0, 1);
  const px2 = clamp((pageRect.x + pageRect.w) / pageWidth, 0, 1);
  const py2 = clamp((pageRect.y + pageRect.h) / pageHeight, 0, 1);
  return {
    x: px1,
    y: py1,
    w: Math.max(0, px2 - px1),
    h: Math.max(0, py2 - py1),
  };
}

/**
 * Quy đổi hộp chuẩn hoá `0..1` trên trang (`pageWidth × pageHeight`) ngược về
 * hộp chuẩn hoá `0..1` trên ảnh (`imageWidth × imageHeight`) theo `object-fit: contain`.
 */
export function pageNormalizedBoxToImage(
  box: NormalizedBox,
  imageWidth: number,
  imageHeight: number,
  pageWidth: number,
  pageHeight: number,
): NormalizedBox {
  if (imageWidth <= 0 || imageHeight <= 0 || pageWidth <= 0 || pageHeight <= 0) {
    const x1 = clamp(box.x, 0, 1);
    const y1 = clamp(box.y, 0, 1);
    const x2 = clamp(box.x + Math.max(0, box.w), 0, 1);
    const y2 = clamp(box.y + Math.max(0, box.h), 0, 1);
    return { x: x1, y: y1, w: Math.max(0, x2 - x1), h: Math.max(0, y2 - y1) };
  }

  const imageRect = pageRectToImage(
    {
      x: box.x * pageWidth,
      y: box.y * pageHeight,
      w: Math.max(0, box.w) * pageWidth,
      h: Math.max(0, box.h) * pageHeight,
    },
    imageWidth,
    imageHeight,
    pageWidth,
    pageHeight,
  );
  return {
    x: clamp(imageRect.x / imageWidth, 0, 1),
    y: clamp(imageRect.y / imageHeight, 0, 1),
    w: clamp(imageRect.w / imageWidth, 0, 1),
    h: clamp(imageRect.h / imageHeight, 0, 1),
  };
}
