// src/shared/utils/panelBoundingBox.ts

export interface ParsedBoundingBox {
  percentX: number;
  percentY: number;
  percentW: number;
  percentH: number;
  pixelX: number;
  pixelY: number;
  pixelW: number;
  pixelH: number;
  corners?: Array<{ x: number; y: number }>;
  borderless?: boolean;
}

export function parseBoundingBox(
  boundingBox?: string | null,
  pageWidth = 1200,
  pageHeight = 1800,
): ParsedBoundingBox {
  const fallback: ParsedBoundingBox = {
    percentX: 10,
    percentY: 10,
    percentW: 80,
    percentH: 35,
    pixelX: Math.round(0.1 * pageWidth),
    pixelY: Math.round(0.1 * pageHeight),
    pixelW: Math.round(0.8 * pageWidth),
    pixelH: Math.round(0.35 * pageHeight),
  };
  if (!boundingBox) return fallback;
  try {
    const p = typeof boundingBox === 'string' ? JSON.parse(boundingBox) : boundingBox;
    const corners = Array.isArray(p.corners) ? p.corners : undefined;
    const borderless = Boolean(p.borderless);

    // Ưu tiên 1: normalized { x, y, w, h } từ Frame Template hoặc layout AI
    if (p.normalized && typeof p.normalized.x === 'number') {
      const norm = p.normalized;
      const isRatio = norm.x <= 1 && norm.w <= 1;
      const norm01X = isRatio ? norm.x : norm.x / 100;
      const norm01Y = isRatio ? norm.y : norm.y / 100;
      const norm01W = isRatio ? norm.w : norm.w / 100;
      const norm01H = isRatio ? norm.h : norm.h / 100;

      const pW = p.pageWidthPx || pageWidth;
      const pH = p.pageHeightPx || pageHeight;

      return {
        percentX: norm01X * 100,
        percentY: norm01Y * 100,
        percentW: norm01W * 100,
        percentH: norm01H * 100,
        pixelX: typeof p.x === 'number' ? p.x : Math.round(norm01X * pW),
        pixelY: typeof p.y === 'number' ? p.y : Math.round(norm01Y * pH),
        pixelW: typeof p.width === 'number' ? p.width : Math.round(norm01W * pW),
        pixelH: typeof p.height === 'number' ? p.height : Math.round(norm01H * pH),
        corners,
        borderless,
      };
    }

    // Ưu tiên 2: unit === 'px' hoặc toạ độ rõ ràng dạng px (> 100 hoặc có pageWidthPx)
    const pW = p.pageWidthPx || pageWidth;
    const pH = p.pageHeightPx || pageHeight;
    const rawX = typeof p.x === 'number' ? p.x : 0;
    const rawY = typeof p.y === 'number' ? p.y : 0;
    const rawW = typeof p.width === 'number' ? p.width : typeof p.w === 'number' ? p.w : pW * 0.8;
    const rawH =
      typeof p.height === 'number' ? p.height : typeof p.h === 'number' ? p.h : pH * 0.35;

    // Ưu tiên 2: coordinateSpace === 'page-normalized' hoặc toạ độ chuẩn hoá 0–1 (tất cả giá trị <= 1)
    const isNormalized01 =
      p.coordinateSpace === 'page-normalized' ||
      (rawX <= 1 && rawY <= 1 && rawW <= 1 && rawH <= 1 && (rawW > 0 || rawH > 0));

    if (isNormalized01) {
      return {
        percentX: rawX * 100,
        percentY: rawY * 100,
        percentW: rawW * 100,
        percentH: rawH * 100,
        pixelX: Math.round(rawX * pW),
        pixelY: Math.round(rawY * pH),
        pixelW: Math.round(rawW * pW),
        pixelH: Math.round(rawH * pH),
        corners,
        borderless,
      };
    }

    // Ưu tiên 3: unit === 'px' hoặc toạ độ rõ ràng dạng px (> 100 hoặc có pageWidthPx)
    if (p.unit === 'px' || rawW > 100 || rawH > 100 || p.pageWidthPx) {
      return {
        percentX: (rawX / pW) * 100,
        percentY: (rawY / pH) * 100,
        percentW: (rawW / pW) * 100,
        percentH: (rawH / pH) * 100,
        pixelX: Math.round(rawX),
        pixelY: Math.round(rawY),
        pixelW: Math.round(rawW),
        pixelH: Math.round(rawH),
        corners,
        borderless,
      };
    }

    // Ưu tiên 4: Định dạng % (0..100)
    return {
      percentX: rawX,
      percentY: rawY,
      percentW: rawW,
      percentH: rawH,
      pixelX: Math.round((rawX / 100) * pW),
      pixelY: Math.round((rawY / 100) * pH),
      pixelW: Math.round((rawW / 100) * pW),
      pixelH: Math.round((rawH / 100) * pH),
      corners,
      borderless,
    };
  } catch {
    return fallback;
  }
}

export function buildBoundingBoxJson(
  percentX: number,
  percentY: number,
  percentW: number,
  percentH: number,
  pageWidth = 1200,
  pageHeight = 1800,
  extra?: { corners?: Array<{ x: number; y: number }>; borderless?: boolean },
): string {
  const normX = Number((percentX / 100).toFixed(4));
  const normY = Number((percentY / 100).toFixed(4));
  const normW = Number((percentW / 100).toFixed(4));
  const normH = Number((percentH / 100).toFixed(4));
  const pixelX = Math.round(normX * pageWidth);
  const pixelY = Math.round(normY * pageHeight);
  const pixelW = Math.round(normW * pageWidth);
  const pixelH = Math.round(normH * pageHeight);

  return JSON.stringify({
    x: pixelX,
    y: pixelY,
    width: pixelW,
    height: pixelH,
    unit: 'px',
    pageWidthPx: pageWidth,
    pageHeightPx: pageHeight,
    normalized: {
      x: normX,
      y: normY,
      w: normW,
      h: normH,
      coordinateSpace: 'page',
    },
    corners: extra?.corners,
    borderless: extra?.borderless,
  });
}

export type StrictBoundingBoxErrorCode =
  | 'PANEL_BOX_INVALID'
  | 'PANEL_UNIT_AMBIGUOUS'
  | 'PANEL_ZERO_AREA'
  | 'PANEL_NOT_RECTANGULAR'
  | 'PANEL_BORDERLESS';

export interface StrictNormalizedBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ParseStrictBoundingBoxResult =
  { ok: true; box: StrictNormalizedBox } | { ok: false; code: StrictBoundingBoxErrorCode };

const STRICT_DUAL_TOLERANCE_PX = 1.5;
const STRICT_DUAL_EPSILON = 1e-9;

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isPositiveFinite(value: unknown): value is number {
  return isFiniteNumber(value) && value > 0;
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function readRawRect(obj: Record<string, unknown>): StrictNormalizedBox | null {
  const x = obj.x;
  const y = obj.y;
  const w = obj.width !== undefined && obj.width !== null ? obj.width : obj.w;
  const h = obj.height !== undefined && obj.height !== null ? obj.height : obj.h;
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(w) || !isFiniteNumber(h)) {
    return null;
  }
  return {
    x: normalizeZero(x),
    y: normalizeZero(y),
    w: normalizeZero(w),
    h: normalizeZero(h),
  };
}

function isEachNumberInRange(box: StrictNormalizedBox, min: number, max: number): boolean {
  return (
    box.x >= min &&
    box.x <= max &&
    box.y >= min &&
    box.y <= max &&
    box.w >= min &&
    box.w <= max &&
    box.h >= min &&
    box.h <= max
  );
}

function resolvePxDenominator(rawVal: unknown, fallbackPx: number): number | null {
  if (rawVal !== undefined && rawVal !== null) {
    return isPositiveFinite(rawVal) ? rawVal : null;
  }
  return fallbackPx;
}

/**
 * Đọc và kiểm tra một khung panel theo cùng quy tắc nghiêm ngặt với PageGeometry.Read ở Backend.
 * Chỉ dùng cho AI và ghim; trả về toạ độ 0–1 theo trang hoặc mã lỗi theo thứ tự ưu tiên cố định.
 */
export function parseStrictBoundingBox(
  json: string | null | undefined,
  pageWidthPx: number,
  pageHeightPx: number,
): ParseStrictBoundingBoxResult {
  if (!isPositiveFinite(pageWidthPx) || !isPositiveFinite(pageHeightPx)) {
    return { ok: false, code: 'PANEL_BOX_INVALID' };
  }
  if (typeof json !== 'string' || !json.trim()) {
    return { ok: false, code: 'PANEL_BOX_INVALID' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, code: 'PANEL_BOX_INVALID' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, code: 'PANEL_BOX_INVALID' };
  }

  const root = parsed as Record<string, unknown>;
  if (root.unit !== undefined && root.unit !== null && typeof root.unit !== 'string') {
    return { ok: false, code: 'PANEL_BOX_INVALID' };
  }
  if (
    root.coordinateSpace !== undefined &&
    root.coordinateSpace !== null &&
    typeof root.coordinateSpace !== 'string'
  ) {
    return { ok: false, code: 'PANEL_BOX_INVALID' };
  }
  if (root.corners !== undefined && root.corners !== null && !Array.isArray(root.corners)) {
    return { ok: false, code: 'PANEL_BOX_INVALID' };
  }
  if (
    root.borderless !== undefined &&
    root.borderless !== null &&
    typeof root.borderless !== 'boolean'
  ) {
    return { ok: false, code: 'PANEL_BOX_INVALID' };
  }

  const hasUnitLabel = typeof root.unit === 'string';
  const hasSpaceLabel = typeof root.coordinateSpace === 'string';
  const unitStr = hasUnitLabel ? (root.unit as string) : '';
  const spaceStr = hasSpaceLabel ? (root.coordinateSpace as string) : '';

  const hasRootAnyField =
    hasOwn(root, 'x') ||
    hasOwn(root, 'y') ||
    hasOwn(root, 'w') ||
    hasOwn(root, 'h') ||
    hasOwn(root, 'width') ||
    hasOwn(root, 'height') ||
    hasOwn(root, 'unit') ||
    hasOwn(root, 'coordinateSpace');

  const hasNormalized = hasOwn(root, 'normalized');
  let normRaw: StrictNormalizedBox | null = null;
  let normLabelValid = false;

  if (hasNormalized) {
    if (!root.normalized || typeof root.normalized !== 'object' || Array.isArray(root.normalized)) {
      return { ok: false, code: 'PANEL_BOX_INVALID' };
    }
    const normObj = root.normalized as Record<string, unknown>;
    normRaw = readRawRect(normObj);
    if (!normRaw || !isEachNumberInRange(normRaw, 0, 1)) {
      return { ok: false, code: 'PANEL_BOX_INVALID' };
    }
    if (
      normObj.coordinateSpace !== undefined &&
      normObj.coordinateSpace !== null &&
      typeof normObj.coordinateSpace !== 'string'
    ) {
      return { ok: false, code: 'PANEL_BOX_INVALID' };
    }
    const normSpaceStr = typeof normObj.coordinateSpace === 'string' ? normObj.coordinateSpace : '';
    normLabelValid = normSpaceStr === 'page' || normSpaceStr === 'page-normalized';
  }

  let ambiguous = false;
  let rootBox: StrictNormalizedBox | null = null;

  const parseRootLabeled = (): StrictBoundingBoxErrorCode | null => {
    const rootRaw = readRawRect(root);
    if (!rootRaw) {
      return 'PANEL_BOX_INVALID';
    }
    if (rootRaw.w < 0 || rootRaw.h < 0) {
      return 'PANEL_BOX_INVALID';
    }
    if ((!hasUnitLabel && !hasSpaceLabel) || (hasUnitLabel && hasSpaceLabel)) {
      ambiguous = true;
      return null;
    }

    if (hasUnitLabel) {
      if (unitStr === 'px') {
        const refW = resolvePxDenominator(root.pageWidthPx, pageWidthPx);
        const refH = resolvePxDenominator(root.pageHeightPx, pageHeightPx);
        if (refW === null || refH === null) {
          return 'PANEL_BOX_INVALID';
        }
        const cand: StrictNormalizedBox = {
          x: normalizeZero(rootRaw.x / refW),
          y: normalizeZero(rootRaw.y / refH),
          w: normalizeZero(rootRaw.w / refW),
          h: normalizeZero(rootRaw.h / refH),
        };
        if (
          !isFiniteNumber(cand.x) ||
          !isFiniteNumber(cand.y) ||
          !isFiniteNumber(cand.w) ||
          !isFiniteNumber(cand.h)
        ) {
          return 'PANEL_BOX_INVALID';
        }
        rootBox = cand;
        return null;
      }

      if (unitStr === '%' || unitStr === 'percent') {
        if (!isEachNumberInRange(rootRaw, 0, 100)) {
          return 'PANEL_BOX_INVALID';
        }
        rootBox = {
          x: normalizeZero(rootRaw.x / 100),
          y: normalizeZero(rootRaw.y / 100),
          w: normalizeZero(rootRaw.w / 100),
          h: normalizeZero(rootRaw.h / 100),
        };
        return null;
      }

      ambiguous = true;
      return null;
    }

    if (spaceStr === 'page-normalized') {
      if (!isEachNumberInRange(rootRaw, 0, 1)) {
        return 'PANEL_BOX_INVALID';
      }
      rootBox = rootRaw;
      return null;
    }

    ambiguous = true;
    return null;
  };

  let box: StrictNormalizedBox;
  if (!hasNormalized) {
    const rootErr = parseRootLabeled();
    if (rootErr) {
      return { ok: false, code: rootErr };
    }
    if (ambiguous || !rootBox) {
      return { ok: false, code: 'PANEL_UNIT_AMBIGUOUS' };
    }
    box = rootBox;
  } else {
    if (hasRootAnyField) {
      const rootErr = parseRootLabeled();
      if (rootErr) {
        return { ok: false, code: rootErr };
      }
    }
    if (!normLabelValid || ambiguous || !normRaw) {
      return { ok: false, code: 'PANEL_UNIT_AMBIGUOUS' };
    }
    if (rootBox !== null) {
      const maxDiff = Math.max(
        Math.abs(rootBox.x * pageWidthPx - normRaw.x * pageWidthPx),
        Math.abs(rootBox.y * pageHeightPx - normRaw.y * pageHeightPx),
        Math.abs((rootBox.x + rootBox.w) * pageWidthPx - (normRaw.x + normRaw.w) * pageWidthPx),
        Math.abs((rootBox.y + rootBox.h) * pageHeightPx - (normRaw.y + normRaw.h) * pageHeightPx),
      );
      if (maxDiff > STRICT_DUAL_TOLERANCE_PX + STRICT_DUAL_EPSILON) {
        return { ok: false, code: 'PANEL_UNIT_AMBIGUOUS' };
      }
    }
    box = normRaw;
  }

  const hasZeroArea =
    box.w === 0 || box.h === 0 || (rootBox !== null && (rootBox.w === 0 || rootBox.h === 0));
  if (hasZeroArea) {
    return { ok: false, code: 'PANEL_ZERO_AREA' };
  }
  if (Array.isArray(root.corners) && root.corners.length > 0) {
    return { ok: false, code: 'PANEL_NOT_RECTANGULAR' };
  }
  if (root.borderless === true) {
    return { ok: false, code: 'PANEL_BORDERLESS' };
  }

  return { ok: true, box };
}
