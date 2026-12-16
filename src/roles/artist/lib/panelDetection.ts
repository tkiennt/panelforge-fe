import { translate } from '@/lib/i18n';

/**
 * panelDetection.ts - Nhận diện & tách panel manga từ ảnh phác thảo toàn trang (công đoạn PENCIL).
 *
 * Thuật toán XY-cut đệ quy:
 * 1. Chuyển ảnh sang độ sáng, lấy mẫu giữ nguyên tỉ lệ (cạnh dài tối đa MAX_SAMPLE_SIDE).
 * 2. Ngưỡng mực cục bộ: điểm tối hơn nền giấy xung quanh là "mực", nhờ vậy nét chì nhạt,
 *    giấy ngả màu, giấy tối dần ở mép và nền xám quanh trang vẫn xử lý được.
 * 3. Bỏ hạt bụi đơn lẻ, rồi với mỗi vùng: cắt sát vùng có mực (lề trang không bao giờ là rãnh),
 *    tìm rãnh đủ dày theo chiều ngang trước, chiều dọc sau: rãnh sạch hoàn toàn, rãnh ít nét vắt qua
 *    (LOOSE_GUTTER_NOISE), hoặc rãnh bị bóng thoại/nét đè nhưng đoạn mực co cụm (≤ 25% chiều dài hàng,
 *    hai đầu không chạm viền khung và các hàng trong dải chồng lấn vị trí cản trở).
 *    Giữ lại các khung nhỏ (ngưỡng 2.5% trang) nếu có viền khung khép kín (như khung "đôi mắt").
 *    Ảnh xoay nghiêng luôn trả toạ độ đỉnh polygon (corners) để cắt clip chính xác, tránh dính mép khung lân cận.
 *    Vùng không có rãnh mà là một khung bao nhiều khung con thì bóc viền rồi tách bên trong.
 *    Nếu dò rãnh trắng chỉ thu được ≤ 1 khung trên trang nền/rãnh tối (hồi tưởng), đảo mặt nạ vùng sáng
 *    và chạy XY-cut theo rãnh đen dày ≥ minGutter.
 *    Trước đó ước lượng góc nghiêng 2 pha (ảnh scan/chụp lệch tới ±8°) và xoay thẳng mặt nạ.
 * 4. Thứ tự đọc theo cây cắt: trên → dưới; trong một hàng thì phải → trái (RTL) hoặc trái → phải (LTR / vertical).
 *
 * ĐẢM BẢO NGUYÊN TẮC: chỉ tách panel, KHÔNG xử lý thoại hay chữ.
 */

export interface DetectedPanelBox {
  panelNumber: number;
  readingOrder: number;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  w: number; // normalized 0..1
  h: number; // normalized 0..1
  borderless?: boolean;
  /** Khung cắt xéo: các đỉnh 0..1 tính trong hộp (x, y, w, h); không có = hình chữ nhật. */
  corners?: Array<{ x: number; y: number }>;
}

export interface PanelDetectionResult {
  panels: DetectedPanelBox[];
  detectedCount: number;
  method: 'gutter-analysis';
  /** Kích thước thật của ảnh nguồn (px), khi tải được ảnh. */
  imageWidth?: number;
  imageHeight?: number;
}

export type ReadingDirection = 'rtl' | 'ltr' | 'vertical';

export interface PanelDetectionOptions {
  /** Hướng đọc ('rtl' mặc định, 'ltr', hoặc 'vertical' ưu tiên cắt tầng từ trên xuống và giữ trái→phải trong hàng). */
  readingDirection?: ReadingDirection;
  /** @deprecated Không còn dùng: toạ độ được chuẩn hoá theo chính ảnh. */
  pageWidth?: number;
  /** @deprecated Không còn dùng: toạ độ được chuẩn hoá theo chính ảnh. */
  pageHeight?: number;
  /** @deprecated Không còn dùng: lề được xác định từ vùng có mực. */
  safeMarginPercent?: number;
  /** @deprecated Không còn dùng: rãnh tối thiểu tính theo kích thước ảnh. */
  gutterGapPercent?: number;
}

/** Cạnh dài tối đa của ảnh mẫu dùng để phân tích. */
const MAX_SAMPLE_SIDE = 1200;
/** Rãnh phải dày ít nhất tỉ lệ này của cạnh ngắn (≈5px ở ảnh mẫu 1200×850). */
const MIN_GUTTER_RATIO = 0.006;
/** Mảnh nhỏ hơn tỉ lệ này của trang (theo chiều cắt) coi là nhiễu: số trang, chữ ký, vết bẩn. */
const MIN_PANEL_RATIO = 0.025;
/** Rãnh "sạch": số điểm mực mỗi hàng ≤ tỉ lệ này của chiều dài hàng. */
const STRICT_GUTTER_NOISE = 0.0015;
/** Rãnh có nét vắt qua: cho phép tới tỉ lệ này, miễn hai đầu hàng không chạm viền khung. */
const LOOSE_GUTTER_NOISE = 0.03;
/** Vật thể vắt qua rãnh (bóng thoại): chiếm tối đa tỉ lệ này của chiều dài hàng. */
const GUTTER_OBSTACLE_MAX_RATIO = 0.25;
/** Dải ở hai đầu hàng/cột dùng để kiểm tra viền khung (cần 0.08 để nhận diện viền khi bóng thoại đè lẹm mép khung ~15px). */
const EDGE_BAND_RATIO = 0.08;
/** Một cạnh vùng là viền khung khi hàng/cột ở cạnh đó phủ mực ≥ tỉ lệ này. */
const BOX_LINE_RATIO = 0.75;
/** Viền bao có thể nằm lùi vào trong mép vùng (bóng đổ, mép giấy) tối đa tỉ lệ này. */
const BOX_SEARCH_RATIO = 0.06;
/** Cửa sổ ước lượng nền giấy cục bộ (tỉ lệ cạnh dài) và độ tương phản tối thiểu để là mực. */
const LOCAL_WINDOW_RATIO = 1 / 40;
const LOCAL_CONTRAST = 0.15;
/** Điểm tối hơn mức này luôn là mực (mảng đen đặc như bầu trời đêm). */
const ABSOLUTE_INK = 96;
const MAX_DEPTH = 8;
/** Chỉnh nghiêng 2 pha: pha thô bước 1° trong ±MAX_SKEW_DEG, pha tinh bước 0.25° quanh góc tốt nhất. */
const MAX_SKEW_DEG = 8;
const SKEW_COARSE_STEP_DEG = 1;
const SKEW_STEP_DEG = 0.25;
const MIN_SKEW_DEG = 0.3;
/** Rãnh chéo: hai đầu đường cắt lệch nhau tối đa tỉ lệ này của chiều dài đường (~50°). */
const SLANT_MAX_SHIFT = 1.2;
/** Rãnh chéo được phép chạm mực ở tối đa tỉ lệ này số điểm lấy mẫu (nét vắt qua). */
const SLANT_NOISE = 0.03;
/** Hai đầu đường cắt (tỉ lệ này mỗi đầu) phải sạch hẳn: không cắt xuyên viền khung. */
const SLANT_CLEAN_ENDS = 0.04;
/** Mỗi mảnh của đường cắt chéo phải dày ít nhất ngần này lần kích thước khung tối thiểu. */
const SLANT_MIN_PIECE_FACTOR = 2;
/** Trang hồi tưởng rãnh đen: dải mật độ điểm tối hợp lệ và ngưỡng rãnh đen (~88% mực). */
const DARK_GUTTER_MIN_RATIO = 0.12;
const DARK_GUTTER_MAX_RATIO = 0.92;
const DARK_GUTTER_LUM = 120;
const DARK_GUTTER_BRIGHT_TOL = 0.12;
const DARK_PANEL_MIN_FACTOR = 1.5;
const DARK_PANEL_MIN_BRIGHT_RATIO = 0.25;
const DARK_PANEL_MIN_COVERAGE = 0.15;

interface Region {
  x0: number;
  y0: number;
  x1: number; // exclusive
  y1: number; // exclusive
}

type Axis = 'rows' | 'cols';
type Pt = { x: number; y: number };
/** Khung tìm được: chuẩn hoá 0..1 theo ảnh; corners (nếu có) tính trong hộp của khung. */
export type DetectedBox = { x: number; y: number; w: number; h: number; corners?: Pt[] };

/** Chuyển RGBA sang độ sáng 0..255. */
export function rgbaToLuminance(rgba: Uint8ClampedArray, pixelCount: number): Uint8Array {
  const lum = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    const o = i * 4;
    lum[i] = Math.round(0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2]);
  }
  return lum;
}

/** Xoá các điểm đơn lẻ không có láng giềng 8-hướng (nhiễu scan/hạt bụi). */
function removeIsolatedPixels(raw: Uint8Array, width: number, height: number): Uint8Array {
  const mask = new Uint8Array(raw.length);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    const prev = row - width;
    const next = row + width;
    for (let x = 1; x < width - 1; x++) {
      const i = row + x;
      if (!raw[i]) continue;
      if (
        raw[prev + x - 1] |
        raw[prev + x] |
        raw[prev + x + 1] |
        raw[row + x - 1] |
        raw[row + x + 1] |
        raw[next + x - 1] |
        raw[next + x] |
        raw[next + x + 1]
      ) {
        mask[i] = 1;
      }
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (y > 0 && y < height - 1 && x > 0 && x < width - 1) continue;
      const i = y * width + x;
      if (!raw[i]) continue;
      search: for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if ((dx === 0 && dy === 0) || nx < 0 || nx >= width) continue;
          if (raw[ny * width + nx]) {
            mask[i] = 1;
            break search;
          }
        }
      }
    }
  }
  return mask;
}

/**
 * Mặt nạ mực (1 = mực). Ngưỡng cục bộ: điểm tối hơn nền xung quanh ≥ LOCAL_CONTRAST là mực,
 * nên giấy tối dần ở mép, giấy ngả màu, nền xám quanh trang và nét chì nhạt đều xử lý được.
 * Bỏ các điểm mực đứng riêng lẻ (bụi scan).
 */
function buildInkMask(lum: Uint8Array, width: number, height: number): Uint8Array {
  const iw = width + 1;
  const integral = new Uint32Array(iw * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const rowOffset = y * width;
    const prevInt = y * iw;
    const curInt = (y + 1) * iw;
    for (let x = 0; x < width; x++) {
      rowSum += lum[rowOffset + x];
      integral[curInt + x + 1] = integral[prevInt + x + 1] + rowSum;
    }
  }
  const half = Math.max(4, Math.round(Math.max(width, height) * LOCAL_WINDOW_RATIO));
  const raw = new Uint8Array(width * height);
  const contrastFactor = 1 - LOCAL_CONTRAST;
  for (let y = 0; y < height; y++) {
    const ya = Math.max(0, y - half);
    const yb = Math.min(height, y + half + 1);
    const dy = yb - ya;
    const yRow = y * width;
    const intYa = ya * iw;
    const intYb = yb * iw;
    for (let x = 0; x < width; x++) {
      const v = lum[yRow + x];
      if (v < ABSOLUTE_INK) {
        raw[yRow + x] = 1;
        continue;
      }
      const xa = Math.max(0, x - half);
      const xb = Math.min(width, x + half + 1);
      const sum =
        integral[intYb + xb] - integral[intYa + xb] - integral[intYb + xa] + integral[intYa + xa];
      if (v * (dy * (xb - xa)) < sum * contrastFactor) raw[yRow + x] = 1;
    }
  }
  return removeIsolatedPixels(raw, width, height);
}

/** Mặt nạ vùng sáng (1 = nền giấy sáng) dùng cho trang hồi tưởng rãnh đen. */
function buildBrightMask(lum: Uint8Array, width: number, height: number): Uint8Array {
  const raw = new Uint8Array(lum.length);
  for (let i = 0; i < lum.length; i++) {
    if (lum[i] >= DARK_GUTTER_LUM) raw[i] = 1;
  }
  return removeIsolatedPixels(raw, width, height);
}

/** Số điểm mực trên từng hàng (axis 'rows') hoặc từng cột ('cols') của vùng. */
function project(mask: Uint8Array, width: number, r: Region, axis: Axis): Uint32Array {
  const out = new Uint32Array(axis === 'rows' ? r.y1 - r.y0 : r.x1 - r.x0);
  for (let y = r.y0; y < r.y1; y++) {
    const row = y * width;
    for (let x = r.x0; x < r.x1; x++) {
      if (!mask[row + x]) continue;
      out[axis === 'rows' ? y - r.y0 : x - r.x0]++;
    }
  }
  return out;
}

/** Khoảng giao của đa giác trên một hàng (axis 'rows') hoặc cột ('cols'), toạ độ tương đối [0..cross]. */
function polySpanAt(
  poly: Pt[],
  axis: Axis,
  absCoord: number,
  crossMin: number,
  crossMax: number,
): [number, number] {
  const linePos = absCoord + 0.5;
  let minHit = Infinity;
  let maxHit = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ac = axis === 'rows' ? a.y : a.x;
    const bc = axis === 'rows' ? b.y : b.x;
    if ((ac <= linePos && bc > linePos) || (bc <= linePos && ac > linePos)) {
      const t = (linePos - ac) / (bc - ac);
      const hit = axis === 'rows' ? a.x + (b.x - a.x) * t : a.y + (b.y - a.y) * t;
      if (hit < minHit) minHit = hit;
      if (hit > maxHit) maxHit = hit;
    }
  }
  const cross = crossMax - crossMin;
  if (minHit > maxHit) return [0, cross];
  const s = Math.max(0, Math.min(cross, Math.floor(minHit) - crossMin));
  const e = Math.max(s, Math.min(cross, Math.ceil(maxHit) - crossMin));
  return [s, e];
}

/**
 * Hàng/cột có tín hiệu ở cả hai đầu (trong dải EDGE_BAND_RATIO): nằm bên trong một khung,
 * không thể là rãnh dù gần như trống. Với mảnh đa giác (poly !== null), bám theo biên đa giác.
 */
function framedEnds(
  mask: Uint8Array,
  width: number,
  r: Region,
  axis: Axis,
  poly: Pt[] | null = null,
): { framed: Uint8Array; spans: Int32Array | null } {
  const len = axis === 'rows' ? r.y1 - r.y0 : r.x1 - r.x0;
  const cross = axis === 'rows' ? r.x1 - r.x0 : r.y1 - r.y0;
  const crossMin = axis === 'rows' ? r.x0 : r.y0;
  const crossMax = axis === 'rows' ? r.x1 : r.y1;
  const out = new Uint8Array(len);
  const spans = poly ? new Int32Array(len * 2) : null;

  for (let i = 0; i < len; i++) {
    let spanStart = 0;
    let spanEnd = cross;
    if (poly && spans) {
      const [s, e] = polySpanAt(
        poly,
        axis,
        (axis === 'rows' ? r.y0 : r.x0) + i,
        crossMin,
        crossMax,
      );
      spanStart = s;
      spanEnd = e;
      spans[i * 2] = s;
      spans[i * 2 + 1] = e;
    }
    const spanLen = spanEnd - spanStart;
    if (spanLen <= 4) {
      out[i] = 1;
      continue;
    }
    const band = Math.min(spanLen, Math.max(2, Math.round(spanLen * EDGE_BAND_RATIO)));
    let start = 0;
    let end = 0;
    for (let k = 0; k < band; k++) {
      const a =
        axis === 'rows'
          ? (r.y0 + i) * width + r.x0 + spanStart + k
          : (r.y0 + spanStart + k) * width + r.x0 + i;
      const b =
        axis === 'rows'
          ? (r.y0 + i) * width + r.x0 + spanEnd - 1 - k
          : (r.y0 + spanEnd - 1 - k) * width + r.x0 + i;
      start |= mask[a];
      end |= mask[b];
    }
    out[i] = start & end;
  }
  return { framed: out, spans };
}

/**
 * Vùng là một khung có viền bao quanh: trả về phần bên trong viền (đã bỏ nét viền),
 * hoặc null nếu một trong bốn cạnh không phải nét viền.
 */
function innerOfBox(mask: Uint8Array, width: number, r: Region): Region | null {
  const rows = project(mask, width, r, 'rows');
  const cols = project(mask, width, r, 'cols');
  const w = r.x1 - r.x0;
  const h = r.y1 - r.y0;
  const reach = Math.max(3, Math.round(Math.min(w, h) * BOX_SEARCH_RATIO));
  const lineRows = (i: number) => rows[i] >= w * BOX_LINE_RATIO;
  const lineCols = (i: number) => cols[i] >= h * BOX_LINE_RATIO;
  const firstLine = (n: number, isLine: (i: number) => boolean, fromEnd: boolean) => {
    for (let k = 0; k < Math.min(reach, n); k++) if (isLine(fromEnd ? n - 1 - k : k)) return k;
    return -1;
  };
  const skipLine = (n: number, isLine: (i: number) => boolean, fromEnd: boolean, k: number) => {
    while (k < n && isLine(fromEnd ? n - 1 - k : k)) k++;
    return k;
  };
  const t = firstLine(h, lineRows, false);
  const b = firstLine(h, lineRows, true);
  const l = firstLine(w, lineCols, false);
  const rr = firstLine(w, lineCols, true);
  if (t < 0 || b < 0 || l < 0 || rr < 0) return null;
  const inner = {
    x0: r.x0 + skipLine(w, lineCols, false, l),
    y0: r.y0 + skipLine(h, lineRows, false, t),
    x1: r.x1 - skipLine(w, lineCols, true, rr),
    y1: r.y1 - skipLine(h, lineRows, true, b),
  };
  return inner.x1 > inner.x0 && inner.y1 > inner.y0 ? inner : null;
}

/** Thu vùng về sát phần có mực; null nếu vùng trống. */
function trimRegion(mask: Uint8Array, width: number, r: Region): Region | null {
  const rows = project(mask, width, r, 'rows');
  const cols = project(mask, width, r, 'cols');
  let top = 0;
  while (top < rows.length && rows[top] === 0) top++;
  if (top === rows.length) return null;
  let bottom = rows.length - 1;
  while (rows[bottom] === 0) bottom--;
  let left = 0;
  while (cols[left] === 0) left++;
  let right = cols.length - 1;
  while (cols[right] === 0) right--;
  return { x0: r.x0 + left, y0: r.y0 + top, x1: r.x0 + right + 1, y1: r.y0 + bottom + 1 };
}

/**
 * Chia vùng theo một trục thành các đoạn có mực, ngăn cách bởi rãnh đủ dày. Một hàng thuộc
 * rãnh khi:
 * 1. Sạch hẳn (counts <= strictTol);
 * 2. Nét vắt qua nhỏ (counts <= looseTol) và hai đầu hàng không chạm viền khung;
 * 3. Nét/bóng thoại chiếm một đoạn liền <= 25% chiều dài hàng, phần còn lại sạch, và hai đầu
 *    không chạm viền khung. Các đoạn bị chặn trong dải rãnh phải chồng lên nhau.
 * Đoạn quá ngắn (nhiễu) bị bỏ.
 * Trả về toạ độ tương đối [start, end).
 */
function findSegments(
  mask: Uint8Array,
  width: number,
  r: Region,
  axis: Axis,
  minGutter: number,
  minSegment: number,
  allowLoose = true,
  poly: Pt[] | null = null,
): { segments: Array<[number, number]>; loose: boolean } {
  const counts = project(mask, width, r, axis);
  const { framed, spans } = framedEnds(mask, width, r, axis, poly);
  const len = counts.length;
  const cross = axis === 'rows' ? r.x1 - r.x0 : r.y1 - r.y0;
  const strictTol = Math.floor(cross * STRICT_GUTTER_NOISE);
  const looseRatio = poly === null ? LOOSE_GUTTER_NOISE : LOOSE_GUTTER_NOISE * 0.5;
  const looseTol = Math.max(1, Math.floor(cross * looseRatio));
  const maxObstacleSpan = Math.floor(cross * GUTTER_OBSTACLE_MAX_RATIO);

  type Span = { first: number; last: number };
  const obstacleSpans: Array<Span | null> = new Array(len).fill(null);
  const bridgedEdges = poly ? new Uint8Array(len) : null;

  if (allowLoose) {
    for (let k = 0; k < len; k++) {
      if (counts[k] <= strictTol || framed[k]) continue;
      const spanStart = spans ? spans[k * 2] : 0;
      const spanEnd = spans ? spans[k * 2 + 1] : cross;
      let first = -1;
      let last = -1;
      for (let c = spanStart; c < spanEnd; c++) {
        const x = axis === 'rows' ? r.x0 + c : r.x0 + k;
        const y = axis === 'rows' ? r.y0 + k : r.y0 + c;
        if (mask[y * width + x]) {
          if (first === -1) first = c;
          last = c;
        }
      }
      if (first !== -1) {
        const inkSpan = last - first + 1;
        if (inkSpan <= maxObstacleSpan) {
          obstacleSpans[k] = { first, last };
        }
        // Trong mảnh cắt chéo, hàng có mực ở hai phía đối diện (viền trái + viền chéo) không phải nhiễu rãnh.
        if (
          bridgedEdges &&
          counts[k] <= looseTol &&
          inkSpan > Math.floor((spanEnd - spanStart) * 0.45)
        ) {
          bridgedEdges[k] = 1;
        }
      }
    }
  }

  const canBeGutterLine = (k: number) =>
    counts[k] <= strictTol ||
    (allowLoose &&
      !framed[k] &&
      ((poly === null && counts[k] <= looseTol && (!bridgedEdges || !bridgedEdges[k])) ||
        obstacleSpans[k] !== null));

  const segments: Array<[number, number]> = [];
  let loose = false;
  let segStart = 0;
  let i = 0;
  while (i < len) {
    if (!canBeGutterLine(i)) {
      i++;
      continue;
    }
    let j = i;
    let runMaxFirst = -Infinity;
    let runMinLast = Infinity;
    let hasObstacle = false;

    while (j < len && canBeGutterLine(j)) {
      const span = obstacleSpans[j];
      if (span && (poly !== null || counts[j] > looseTol)) {
        const newMaxFirst = Math.max(runMaxFirst, span.first);
        const newMinLast = Math.min(runMinLast, span.last);
        if (hasObstacle && newMaxFirst > newMinLast) {
          break;
        }
        runMaxFirst = newMaxFirst;
        runMinLast = newMinLast;
        hasObstacle = true;
      }
      j++;
    }

    // Dải ở đầu/cuối vùng chỉ bỏ khi có một đoạn sạch hẳn ngăn cách (như khoảng trống trước số
    // trang); dải chỉ có nét viền liền (đáy khung cắt xéo) là một phần của khung, giữ lại.
    let cleanRun = 0;
    let separated = false;
    for (let k = i; k < j && !separated; k++) {
      cleanRun = counts[k] <= strictTol ? cleanRun + 1 : 0;
      if (cleanRun >= minGutter) separated = true;
    }
    if (i === 0 && separated) {
      segStart = j; // dải gần như trống ở đầu vùng: bỏ
    } else if (j === len && separated) {
      segments.push([segStart, i]); // dải gần như trống ở cuối vùng: bỏ
      segStart = len;
    } else if (i === 0 || j === len) {
      // giữ nguyên trong đoạn hiện tại
    } else if (j - i >= minGutter && i > segStart) {
      if (hasObstacle) {
        // Chỉ cho dùng quy tắc vật cản khi dải rãnh nằm giữa hai viền khung thật:
        // trong khoảng nhỏ (<= 3 * minGutter hàng/cột) ngay trước dải và ngay sau dải,
        // mỗi bên phải có một viền khung thật (hàng có mực >= 75% chiều dài, nhưng không
        // phải khối tranh đặc kéo dài).
        const borderReach = Math.max(1, 3 * minGutter);
        const lineThreshold = cross * BOX_LINE_RATIO;

        const hasRealBorder = (start: number, end: number, step: -1 | 1): boolean => {
          let foundLine = false;
          let consecutiveHigh = 0;
          let k = start;
          while (step === 1 ? k < end : k >= end) {
            if (counts[k] >= lineThreshold) {
              foundLine = true;
              consecutiveHigh++;
              if (consecutiveHigh > borderReach) {
                // Khối đặc kéo dài quá 3 * minGutter -> không phải viền khung
                return false;
              }
            } else if (foundLine) {
              // Đã qua nét viền và mực giảm xuống trong lòng khung
              break;
            }
            k += step;
          }
          return foundLine && consecutiveHigh <= borderReach;
        };

        const hasBorderBefore = hasRealBorder(i - 1, Math.max(0, i - 1 - 2 * borderReach), -1);
        const hasBorderAfter = hasRealBorder(j, Math.min(len, j + 2 * borderReach), 1);

        if (!hasBorderBefore || !hasBorderAfter) {
          // Không có viền hai bên -> không dùng quy tắc vật cản.
          i = j;
          continue;
        }
      }
      segments.push([segStart, i]);
      segStart = j;
      if (hasObstacle) loose = true;
      for (let k = i; k < j && !loose; k++) if (counts[k] > strictTol) loose = true;
    }

    i = j;
  }
  if (segStart < len) segments.push([segStart, len]);
  const isSegmentValid = ([s, e]: [number, number]) => {
    if (e - s >= minSegment) return true;
    const subRegion: Region =
      axis === 'rows' ? { ...r, y0: r.y0 + s, y1: r.y0 + e } : { ...r, x0: r.x0 + s, x1: r.x0 + e };
    const trimmed = trimRegion(mask, width, subRegion);
    if (!trimmed) return false;
    return innerOfBox(mask, width, trimmed) !== null;
  };
  return { segments: segments.filter(isSegmentValid), loose };
}

/**
 * Ước lượng góc nghiêng (radian) theo 2 pha (thô ±8° bước 1°, tinh ±1° bước 0.25°):
 * góc làm biểu đồ chiếu theo hàng "sắc" nhất. 0 nếu gần như thẳng.
 */
function estimateSkew(mask: Uint8Array, width: number, height: number, inkCount: number): number {
  const cx = width / 2;
  const cy = height / 2;
  const step = Math.max(1, Math.floor(inkCount / 60000));
  const capacity = Math.ceil(inkCount / step) + 1;
  const xs = new Float32Array(capacity);
  const ys = new Float32Array(capacity);
  let count = 0;
  let seen = 0;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    const dy = y - cy;
    for (let x = 0; x < width; x++) {
      if (!mask[row + x] || seen++ % step) continue;
      xs[count] = x - cx;
      ys[count] = dy;
      count++;
    }
  }
  const diag = Math.ceil(Math.hypot(width, height));
  const hist = new Uint32Array(diag * 2 + 1);
  const scoreAngle = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    const s = Math.sin(a);
    const c = Math.cos(a);
    hist.fill(0);
    for (let k = 0; k < count; k++) hist[Math.round(-xs[k] * s + ys[k] * c) + diag]++;
    let score = 0;
    for (let k = 0; k < hist.length; k++) score += hist[k] * hist[k];
    return score;
  };

  let coarseBest = 0;
  let coarseScore = -1;
  for (let deg = -MAX_SKEW_DEG; deg <= MAX_SKEW_DEG + 1e-9; deg += SKEW_COARSE_STEP_DEG) {
    const score = scoreAngle(deg);
    if (score > coarseScore) {
      coarseScore = score;
      coarseBest = deg;
    }
  }

  let bestDeg = coarseBest;
  let bestScore = -1;
  const fineMin = Math.max(-MAX_SKEW_DEG, coarseBest - SKEW_COARSE_STEP_DEG);
  const fineMax = Math.min(MAX_SKEW_DEG, coarseBest + SKEW_COARSE_STEP_DEG);
  for (let deg = fineMin; deg <= fineMax + 1e-9; deg += SKEW_STEP_DEG) {
    const score = scoreAngle(deg);
    if (score > bestScore) {
      bestScore = score;
      bestDeg = deg;
    }
  }
  return Math.abs(bestDeg) < MIN_SKEW_DEG ? 0 : (bestDeg * Math.PI) / 180;
}

/** Điểm (x, y) trên ảnh đã xoay thẳng → toạ độ trên ảnh gốc. */
function toSource(x: number, y: number, width: number, height: number, angle: number) {
  const cx = width / 2;
  const cy = height / 2;
  const s = Math.sin(angle);
  const c = Math.cos(angle);
  return { x: cx + (x - cx) * c - (y - cy) * s, y: cy + (x - cx) * s + (y - cy) * c };
}

/** Xoay mặt nạ cho thẳng (láng giềng gần nhất); phần ngoài ảnh gốc nhận giá trị 0. */
function rotateMask(mask: Uint8Array, width: number, height: number, angle: number): Uint8Array {
  const out = new Uint8Array(mask.length);
  const cx = width / 2;
  const cy = height / 2;
  const s = Math.sin(angle);
  const c = Math.cos(angle);
  for (let y = 0; y < height; y++) {
    const dy = y - cy;
    const row = y * width;
    const baseX = cx - dy * s;
    const baseY = cy + dy * c;
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const sx = Math.round(baseX + dx * c);
      const sy = Math.round(baseY + dx * s);
      if (sx >= 0 && sx < width && sy >= 0 && sy < height) out[row + x] = mask[sy * width + sx];
    }
  }
  return out;
}

/**
 * Đường cắt chéo qua vùng (tìm kiếm 2 pha thô-tinh, hỗ trợ độ dốc tới ±SLANT_MAX_SHIFT ~50°).
 */
function findSlantedCut(
  mask: Uint8Array,
  width: number,
  r: Region,
  axis: Axis,
  minGutter: number,
  minPiece: number,
): { a: Pt; b: Pt; ink: number } | null {
  const along = axis === 'rows' ? r.x1 - r.x0 : r.y1 - r.y0;
  const across = axis === 'rows' ? r.y1 - r.y0 : r.x1 - r.x0;
  if (along < 8 || across < minPiece * 2) return null;

  const half = Math.max(1, Math.floor(minGutter / 2));
  const sampleStep = Math.max(1, Math.round(along / 300));
  const cleanEnd = Math.max(sampleStep, Math.round(along * SLANT_CLEAN_ENDS));
  const lastI = Math.floor((along - 1) / sampleStep) * sampleStep;

  // Lọc nhanh hai đầu đường cắt trên 1D trước khi cấp phát bảng prefix 2D.
  const linePrefix = (i: number) => {
    const p = new Int32Array(across + 1);
    let acc = 0;
    for (let j = 0; j < across; j++) {
      const x = axis === 'rows' ? r.x0 + i : r.x0 + j;
      const y = axis === 'rows' ? r.y0 + j : r.y0 + i;
      acc += mask[y * width + x];
      p[j + 1] = acc;
    }
    return p;
  };
  const isBandClean = (p: Int32Array, rowOffset: number, c: number) => {
    const lo = Math.max(0, c - half);
    const hi = Math.min(across, c + half + 1);
    return p[rowOffset + hi] - p[rowOffset + lo] === 0;
  };

  const coarseStep = Math.max(2, Math.round(across / 100));
  const scanStep = Math.max(1, Math.floor(minGutter / 2));
  const p0 = linePrefix(0);
  const startS: number[] = [];
  let runStart = -1;
  for (let s = minPiece; s <= across - minPiece; s += scanStep) {
    if (isBandClean(p0, 0, s)) {
      if (runStart === -1) runStart = s;
    } else if (runStart !== -1) {
      const runEnd = s - scanStep;
      if (runEnd - runStart <= coarseStep * 1.5) {
        startS.push(Math.round((runStart + runEnd) / 2));
      } else {
        for (let k = runStart; k <= runEnd; k += coarseStep) startS.push(k);
      }
      runStart = -1;
    }
  }
  if (runStart !== -1) {
    const runEnd = across - minPiece;
    if (runEnd - runStart <= coarseStep * 1.5) {
      startS.push(Math.round((runStart + runEnd) / 2));
    } else {
      for (let k = runStart; k <= runEnd; k += coarseStep) startS.push(k);
    }
  }
  if (startS.length === 0) return null;

  const pLast = linePrefix(lastI);
  const cleanLast = new Uint8Array(across);
  let hasCleanEnd = false;
  for (let c = minPiece; c <= across - minPiece; c++) {
    if (isBandClean(pLast, 0, c)) {
      cleanLast[c] = 1;
      hasCleanEnd = true;
    }
  }
  if (!hasCleanEnd) return null;

  const stride = across + 1;
  const prefix = new Int32Array(along * stride);
  for (let i = 0; i < along; i++) {
    let acc = 0;
    for (let j = 0; j < across; j++) {
      const x = axis === 'rows' ? r.x0 + i : r.x0 + j;
      const y = axis === 'rows' ? r.y0 + j : r.y0 + i;
      acc += mask[y * width + x];
      prefix[i * stride + j + 1] = acc;
    }
  }

  const maxShift = Math.round(along * SLANT_MAX_SHIFT);
  const minShift = Math.max(minGutter * 2, coarseStep);
  const eCoarseStep = Math.max(2, Math.min(Math.max(3, minGutter), coarseStep));
  const coarseMidStep = Math.max(sampleStep, Math.round(along / 90));
  const endSamples = Math.ceil(cleanEnd / sampleStep) * 2;
  const coarseSamples = endSamples + Math.ceil(Math.max(0, along - cleanEnd * 2) / coarseMidStep);
  const coarseBudget = Math.floor(coarseSamples * SLANT_NOISE);
  const fineSamples = Math.ceil(along / sampleStep);
  const fineBudget = Math.floor(fineSamples * SLANT_NOISE);

  const evalCut = (s: number, e: number, midStep: number, cutBudget: number, limitInk: number) => {
    const cLast = Math.round(s + ((e - s) * lastI) / (along - 1));
    if (cLast < 0 || cLast >= across || !cleanLast[cLast]) return Infinity;
    for (let i = sampleStep; i < cleanEnd; i += sampleStep) {
      const c = Math.round(s + ((e - s) * i) / (along - 1));
      if (!isBandClean(prefix, i * stride, c)) return Infinity;
    }
    for (let i = Math.max(cleanEnd, along - cleanEnd); i < lastI; i += sampleStep) {
      const c = Math.round(s + ((e - s) * i) / (along - 1));
      if (!isBandClean(prefix, i * stride, c)) return Infinity;
    }
    let ink = 0;
    const midEnd = along - cleanEnd;
    for (let i = cleanEnd; i < midEnd; i += midStep) {
      const c = Math.round(s + ((e - s) * i) / (along - 1));
      if (isBandClean(prefix, i * stride, c)) continue;
      if (++ink > cutBudget || ink >= limitInk) return Infinity;
    }
    return ink;
  };

  let coarseBest: [number, number] | null = null;
  let coarseBestInk = Infinity;
  for (const s of startS) {
    const eFrom = Math.max(minPiece, s - maxShift);
    const eTo = Math.min(across - minPiece, s + maxShift);
    for (let e = eFrom; e <= eTo; e += eCoarseStep) {
      if (Math.abs(e - s) < minShift) continue;
      const ink = evalCut(s, e, coarseMidStep, coarseBudget, coarseBestInk);
      if (ink < coarseBestInk) {
        coarseBestInk = ink;
        coarseBest = [s, e];
      }
    }
  }
  if (!coarseBest) return null;

  const [cs, ce] = coarseBest;
  const fineStep = Math.max(1, Math.floor(minGutter / 3));
  const fineMinShift = Math.max(minGutter * 2, fineStep);
  const sLo = Math.max(minPiece, cs - coarseStep);
  const sHi = Math.min(across - minPiece, cs + coarseStep);
  const eLo = Math.max(minPiece, ce - eCoarseStep);
  const eHi = Math.min(across - minPiece, ce + eCoarseStep);
  let best: [number, number] | null = null;
  let bestInk = Infinity;

  for (let s = sLo; s <= sHi; s += fineStep) {
    if (!isBandClean(p0, 0, s)) continue;
    for (let e = Math.max(eLo, s - maxShift); e <= Math.min(eHi, s + maxShift); e += fineStep) {
      if (Math.abs(e - s) < fineMinShift) continue;
      const ink = evalCut(s, e, sampleStep, fineBudget, bestInk);
      if (ink < bestInk) {
        bestInk = ink;
        best = [s, e];
      }
    }
  }
  if (!best) {
    const fallbackInk = evalCut(cs, ce, sampleStep, fineBudget, Infinity);
    if (!Number.isFinite(fallbackInk)) return null;
    best = coarseBest;
    bestInk = fallbackInk;
  }

  const [s, e] = best;
  return axis === 'rows'
    ? { a: { x: r.x0, y: r.y0 + s }, b: { x: r.x1, y: r.y0 + e }, ink: bestInk }
    : { a: { x: r.x0 + s, y: r.y0 }, b: { x: r.x0 + e, y: r.y1 }, ink: bestInk };
}

/** < 0: điểm nằm phía trước đường cắt (trên với 'rows', trái với 'cols'). */
function sideOf(axis: Axis, a: Pt, b: Pt, p: Pt): number {
  return axis === 'rows'
    ? p.y - (a.y + ((b.y - a.y) * (p.x - a.x)) / (b.x - a.x))
    : p.x - (a.x + ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y));
}

/** Cắt đa giác theo nửa mặt phẳng f(p) <= 0 (Sutherland–Hodgman). */
function clipPolygon(poly: Pt[], f: (p: Pt) => number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const fp = f(p);
    const fq = f(q);
    if (fp <= 0) out.push(p);
    if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) {
      const t = fp / (fp - fq);
      out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    }
  }
  return out;
}

const rectPolygon = (r: Region): Pt[] => [
  { x: r.x0, y: r.y0 },
  { x: r.x1, y: r.y0 },
  { x: r.x1, y: r.y1 },
  { x: r.x0, y: r.y1 },
];

function polygonArea(poly: Pt[]): number {
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) * 0.5;
}

/** Loại bỏ đỉnh trùng lặp hoặc thẳng hàng sau khi cắt đa giác theo biên ảnh. */
function dedupePolygon(pts: Pt[]): Pt[] {
  const unique: Pt[] = [];
  for (const p of pts) {
    const prev = unique[unique.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-3) unique.push(p);
  }
  if (
    unique.length > 1 &&
    Math.hypot(
      unique[0].x - unique[unique.length - 1].x,
      unique[0].y - unique[unique.length - 1].y,
    ) <= 1e-3
  ) {
    unique.pop();
  }
  if (unique.length <= 3) return unique;
  const clean: Pt[] = [];
  for (let i = 0; i < unique.length; i++) {
    const a = unique[(i - 1 + unique.length) % unique.length];
    const b = unique[i];
    const c = unique[(i + 1) % unique.length];
    const len = Math.hypot(c.x - a.x, c.y - a.y);
    const cross = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    if (len > 1e-3 && cross / len > 1e-3) clean.push(b);
  }
  return clean.length >= 3 ? clean : unique;
}

function clipToBounds(pts: Pt[], width: number, height: number): Pt[] {
  let out = clipPolygon(pts, (p) => -p.x);
  out = clipPolygon(out, (p) => p.x - width);
  out = clipPolygon(out, (p) => -p.y);
  out = clipPolygon(out, (p) => p.y - height);
  return dedupePolygon(out);
}

/** Chấp nhận kết quả bóc viền bao ngoài khi các khung con phủ phần lớn vùng inner hoặc có viền/cắt chéo rõ ràng. */
function isAcceptedInnerSplit(
  mask: Uint8Array,
  width: number,
  inner: Region,
  children: Array<{ r: Region; poly: Pt[] | null }>,
  minPanelW: number,
  minPanelH: number,
): boolean {
  if (children.length < 2) return false;
  if (children.every((c) => innerOfBox(mask, width, c.r) !== null)) return true;

  const innerArea = (inner.x1 - inner.x0) * (inner.y1 - inner.y0);
  if (innerArea <= 0) return false;

  let coveredArea = 0;
  let validCount = 0;
  let hasStandardPanel = false;
  let hasFrameEvidence = false;

  for (const c of children) {
    const cw = c.r.x1 - c.r.x0;
    const ch = c.r.y1 - c.r.y0;
    const boxed = innerOfBox(mask, width, c.r) !== null;
    if ((cw >= minPanelW && ch >= minPanelH) || boxed) validCount++;
    if (cw >= minPanelW * 2 && ch >= minPanelH * 2) hasStandardPanel = true;
    if (boxed || c.poly !== null) hasFrameEvidence = true;
    coveredArea += c.poly && c.poly.length >= 3 ? polygonArea(c.poly) : cw * ch;
  }

  if (validCount < 2 || !hasStandardPanel) return false;
  const coverage = coveredArea / innerArea;
  return coverage >= 0.5 || (hasFrameEvidence && coverage >= 0.35);
}

/**
 * Tìm các đoạn sáng tách biệt bởi rãnh đen dày >= minGutter (mật độ tối >= ~88% cross).
 */
function findDarkSegments(
  brightMask: Uint8Array,
  width: number,
  r: Region,
  axis: Axis,
  minGutter: number,
  minSegment: number,
): Array<[number, number]> {
  const counts = project(brightMask, width, r, axis);
  const { framed } = framedEnds(brightMask, width, r, axis);
  const len = counts.length;
  const cross = axis === 'rows' ? r.x1 - r.x0 : r.y1 - r.y0;
  const strictBrightTol = Math.floor(cross * STRICT_GUTTER_NOISE);
  const looseBrightTol = Math.max(1, Math.floor(cross * DARK_GUTTER_BRIGHT_TOL));

  const isDarkGutterLine = (k: number) =>
    counts[k] <= strictBrightTol || (!framed[k] && counts[k] <= looseBrightTol);

  const segments: Array<[number, number]> = [];
  let segStart = 0;
  let i = 0;
  while (i < len) {
    if (!isDarkGutterLine(i)) {
      i++;
      continue;
    }
    let j = i;
    while (j < len && isDarkGutterLine(j)) j++;

    let cleanRun = 0;
    let separated = false;
    for (let k = i; k < j && !separated; k++) {
      cleanRun = counts[k] <= strictBrightTol ? cleanRun + 1 : 0;
      if (cleanRun >= minGutter) separated = true;
    }
    if (i === 0 && separated) {
      segStart = j;
    } else if (j === len && separated) {
      segments.push([segStart, i]);
      segStart = len;
    } else if (i === 0 || j === len) {
      // Giữ phần sát mép nếu chưa tạo thành rãnh đen phân tách hoàn chỉnh.
    } else if (j - i >= minGutter && i > segStart) {
      segments.push([segStart, i]);
      segStart = j;
    }
    i = j;
  }
  if (segStart < len) segments.push([segStart, len]);
  return segments.filter(([s, e]) => e - s >= minSegment);
}

/** Chế độ dự phòng cho trang hồi tưởng rãnh đen: tách các vùng sáng và kiểm chứng có nét vẽ bên trong. */
function detectDarkGutterLeaves(
  lum: Uint8Array,
  inkMask: Uint8Array,
  width: number,
  height: number,
  angle: number,
  rtl: boolean,
  minGutter: number,
  minPanelW: number,
  minPanelH: number,
): Array<{ r: Region; poly: Pt[] | null }> {
  const rawBright = buildBrightMask(lum, width, height);
  const brightMask = angle ? rotateMask(rawBright, width, height, angle) : rawBright;
  const minBrightW = Math.max(6, Math.round(minPanelW * DARK_PANEL_MIN_FACTOR));
  const minBrightH = Math.max(6, Math.round(minPanelH * DARK_PANEL_MIN_FACTOR));
  const leaves: Array<{ r: Region; poly: Pt[] | null }> = [];

  const visitDark = (region: Region, depth: number) => {
    const r = trimRegion(brightMask, width, region);
    if (!r) return;
    if (r.x1 - r.x0 < minBrightW || r.y1 - r.y0 < minBrightH) return;

    if (depth < MAX_DEPTH) {
      for (const axis of ['rows', 'cols'] as const) {
        const minSeg = axis === 'rows' ? minBrightH : minBrightW;
        const segments = findDarkSegments(brightMask, width, r, axis, minGutter, minSeg);
        const length = axis === 'rows' ? r.y1 - r.y0 : r.x1 - r.x0;
        if (!(segments.length >= 2 || (segments.length === 1 && isShrunk(segments[0], length)))) {
          continue;
        }
        const ordered = axis === 'cols' && rtl ? [...segments].reverse() : segments;
        for (const [s, e] of ordered) {
          const child =
            axis === 'rows'
              ? { ...r, y0: r.y0 + s, y1: r.y0 + e }
              : { ...r, x0: r.x0 + s, x1: r.x0 + e };
          visitDark(child, depth + 1);
        }
        return;
      }
    }
    leaves.push({ r, poly: null });
  };

  visitDark({ x0: 0, y0: 0, x1: width, y1: height }, 0);
  if (leaves.length < 2) return [];

  const valid = leaves.filter(({ r }) => {
    const cw = r.x1 - r.x0;
    const ch = r.y1 - r.y0;
    if (cw < minBrightW || ch < minBrightH) return false;
    let brightPixels = 0;
    for (let y = r.y0; y < r.y1; y++) {
      const row = y * width;
      for (let x = r.x0; x < r.x1; x++) brightPixels += brightMask[row + x];
    }
    if (brightPixels < cw * ch * DARK_PANEL_MIN_BRIGHT_RATIO) return false;

    const insetX = Math.min(Math.floor(cw / 6), Math.max(3, Math.round(cw * 0.05)));
    const insetY = Math.min(Math.floor(ch / 6), Math.max(3, Math.round(ch * 0.05)));
    let interiorInk = 0;
    for (let y = r.y0 + insetY; y < r.y1 - insetY; y++) {
      const row = y * width;
      for (let x = r.x0 + insetX; x < r.x1 - insetX; x++) interiorInk += inkMask[row + x];
    }
    return interiorInk >= 4;
  });

  if (valid.length < 2) return [];
  const totalArea = valid.reduce((sum, { r }) => sum + (r.x1 - r.x0) * (r.y1 - r.y0), 0);
  return totalArea >= width * height * DARK_PANEL_MIN_COVERAGE ? valid : [];
}

function leavesToBoxes(
  leaves: Array<{ r: Region; poly: Pt[] | null }>,
  width: number,
  height: number,
  angle: number,
  pad: number,
): DetectedBox[] {
  const round4 = (v: number) => Number(v.toFixed(4));
  const boxes: DetectedBox[] = [];
  for (const { r, poly } of leaves) {
    // Nới tối đa pad px trong giới hạn ảnh; cắt đa giác theo [0, width] × [0, height] để giữ đúng hình học.
    const padded = {
      x0: Math.max(0, r.x0 - pad),
      y0: Math.max(0, r.y0 - pad),
      x1: Math.min(width, r.x1 + pad),
      y1: Math.min(height, r.y1 + pad),
    };
    if (padded.x1 <= padded.x0 || padded.y1 <= padded.y0) continue;

    let shape = rectPolygon(padded);
    if (poly) {
      let clipped = poly;
      clipped = clipPolygon(clipped, (p) => padded.x0 - p.x);
      clipped = clipPolygon(clipped, (p) => p.x - padded.x1);
      clipped = clipPolygon(clipped, (p) => padded.y0 - p.y);
      clipped = clipPolygon(clipped, (p) => p.y - padded.y1);
      if (clipped.length >= 3) shape = clipped;
    }

    const rotatedPts = angle ? shape.map((p) => toSource(p.x, p.y, width, height, angle)) : shape;
    const clippedPts = clipToBounds(rotatedPts, width, height);
    if (clippedPts.length < 3) continue;

    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const p of clippedPts) {
      if (p.x < x0) x0 = p.x;
      if (p.y < y0) y0 = p.y;
      if (p.x > x1) x1 = p.x;
      if (p.y > y1) y1 = p.y;
    }
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    x1 = Math.min(width, x1);
    y1 = Math.min(height, y1);
    if (x1 <= x0 || y1 <= y0) continue;

    const nx = round4(x0 / width);
    const ny = round4(y0 / height);
    const box: DetectedBox = {
      x: nx,
      y: ny,
      w: round4(Math.min(1 - nx, (x1 - x0) / width)),
      h: round4(Math.min(1 - ny, (y1 - y0) / height)),
    };
    if (poly || angle !== 0) {
      const corners = clippedPts.map((p) => ({
        x: round4(Math.min(1, Math.max(0, (p.x - x0) / (x1 - x0)))),
        y: round4(Math.min(1, Math.max(0, (p.y - y0) / (y1 - y0)))),
      }));
      // Mọi đỉnh sát góc hộp → thực chất là hình chữ nhật, không cần corners.
      const nearCorner = (c: Pt) => (c.x <= 0.03 || c.x >= 0.97) && (c.y <= 0.03 || c.y >= 0.97);
      if (!corners.every(nearCorner)) box.corners = corners;
    }
    boxes.push(box);
  }
  return boxes;
}

/**
 * Lõi thuần (không cần canvas): nhận ảnh độ sáng, trả về các khung đã chuẩn hoá 0..1
 * theo thứ tự đọc. Trả về mảng rỗng nếu ảnh trống hoặc gần như toàn mực.
 */
export function detectPanelsFromLuminance(
  lum: Uint8Array,
  width: number,
  height: number,
  options: { readingDirection?: ReadingDirection } = {},
): DetectedBox[] {
  if (width <= 0 || height <= 0 || lum.length < width * height) return [];
  const rawMask = buildInkMask(lum, width, height);
  let inkCount = 0;
  for (let i = 0; i < rawMask.length; i++) inkCount += rawMask[i];

  let darkCount = 0;
  for (let i = 0; i < lum.length; i++) if (lum[i] < DARK_GUTTER_LUM) darkCount++;
  const darkRatio = darkCount / lum.length;

  if (inkCount === 0) return [];
  if (inkCount > rawMask.length * DARK_GUTTER_MAX_RATIO && darkRatio > DARK_GUTTER_MAX_RATIO) {
    return [];
  }

  // Ảnh scan/chụp hơi nghiêng làm rãnh chéo đi: xoay thẳng trước khi tìm rãnh.
  const angle = estimateSkew(rawMask, width, height, inkCount);
  const mask = angle ? rotateMask(rawMask, width, height, angle) : rawMask;
  const direction = options.readingDirection ?? 'rtl';
  const rtl = direction === 'rtl';
  const minGutter = Math.max(3, Math.round(Math.min(width, height) * MIN_GUTTER_RATIO));
  const minPanelW = Math.max(4, Math.round(width * MIN_PANEL_RATIO));
  const minPanelH = Math.max(4, Math.round(height * MIN_PANEL_RATIO));
  const leaves: Array<{ r: Region; poly: Pt[] | null }> = [];

  // m: mặt nạ của nhánh (sau một đường cắt chéo, phía bên kia đã bị xoá);
  // poly: hình của nhánh khi đã qua đường cắt chéo, null = hình chữ nhật.
  const visit = (region: Region, depth: number, m: Uint8Array, poly: Pt[] | null) => {
    const r = trimRegion(m, width, region);
    if (!r) return;
    const isSmall = r.x1 - r.x0 < minPanelW || r.y1 - r.y0 < minPanelH;
    if (isSmall && innerOfBox(m, width, r) === null) return; // mảnh nhiễu

    if (depth < MAX_DEPTH) {
      const slantSplit = (axis: Axis, cut: { a: Pt; b: Pt }) => {
        const before = m.slice();
        const after = m.slice();
        for (let y = r.y0; y < r.y1; y++) {
          for (let x = r.x0; x < r.x1; x++) {
            if (sideOf(axis, cut.a, cut.b, { x, y }) < 0) after[y * width + x] = 0;
            else before[y * width + x] = 0;
          }
        }
        const base = poly ?? rectPolygon(r);
        const pieces = [
          { mask: before, poly: clipPolygon(base, (p) => sideOf(axis, cut.a, cut.b, p)) },
          { mask: after, poly: clipPolygon(base, (p) => -sideOf(axis, cut.a, cut.b, p)) },
        ];
        if (axis === 'cols' && rtl) pieces.reverse();
        for (const piece of pieces) visit(r, depth + 1, piece.mask, piece.poly);
      };
      const minPiece = (axis: Axis) => (axis === 'rows' ? minPanelH : minPanelW);
      // Đường chéo dễ tách nhầm dải lề mỏng (nhãn, số trang) nên đòi mảnh dày hơn.
      const slantMinPiece = (axis: Axis) => minPiece(axis) * SLANT_MIN_PIECE_FACTOR;
      // Ưu tiên rãnh ngang (tầng), sau đó rãnh dọc (cột) trong tầng. Rãnh thẳng chỉ hợp lệ nhờ
      // "ít nét vắt qua" có thể là viền chéo của hai khung cắt xéo: khi có rãnh chéo sạch hẳn,
      // dùng rãnh chéo.
      for (const axis of ['rows', 'cols'] as const) {
        const { segments, loose } = findSegments(
          m,
          width,
          r,
          axis,
          minGutter,
          minPiece(axis),
          true,
          poly,
        );
        const length = axis === 'rows' ? r.y1 - r.y0 : r.x1 - r.x0;
        if (!(segments.length >= 2 || (segments.length === 1 && isShrunk(segments[0], length))))
          continue;
        if (loose) {
          const cut = findSlantedCut(m, width, r, axis, minGutter, slantMinPiece(axis));
          if (cut && cut.ink === 0) {
            slantSplit(axis, cut);
            return;
          }
        }
        const ordered = axis === 'cols' && rtl ? [...segments].reverse() : segments;
        for (const [s, e] of ordered) {
          const child =
            axis === 'rows'
              ? { ...r, y0: r.y0 + s, y1: r.y0 + e }
              : { ...r, x0: r.x0 + s, x1: r.x0 + e };
          visit(child, depth + 1, m, poly);
        }
        return;
      }
      // Không có rãnh thẳng: thử rãnh chéo (khung cắt xéo).
      for (const axis of ['rows', 'cols'] as const) {
        const cut = findSlantedCut(m, width, r, axis, minGutter, slantMinPiece(axis));
        if (!cut) continue;
        slantSplit(axis, cut);
        return;
      }
    }
    // Không có rãnh: nếu đây là khung viền bao nhiều khung con, bóc viền và tách bên trong.
    if (depth < MAX_DEPTH) {
      const inner = innerOfBox(m, width, r);
      if (inner) {
        const before = leaves.length;
        visit(inner, depth + 1, m, poly);
        const children = leaves.slice(before);
        if (isAcceptedInnerSplit(m, width, inner, children, minPanelW, minPanelH)) return;
        leaves.length = before;
      }
    }
    leaves.push({ r, poly });
  };

  if (inkCount <= rawMask.length * 0.85) {
    visit({ x0: 0, y0: 0, x1: width, y1: height }, 0, mask, null);
  }

  if (
    leaves.length <= 1 &&
    darkRatio >= DARK_GUTTER_MIN_RATIO &&
    darkRatio <= DARK_GUTTER_MAX_RATIO
  ) {
    const darkLeaves = detectDarkGutterLeaves(
      lum,
      mask,
      width,
      height,
      angle,
      rtl,
      minGutter,
      minPanelW,
      minPanelH,
    );
    if (darkLeaves.length >= 2) {
      return leavesToBoxes(darkLeaves, width, height, angle, 0);
    }
  }

  return leavesToBoxes(leaves, width, height, angle, 1);
}

/** Một đoạn duy nhất nhưng ngắn hơn vùng: đã bỏ được nhiễu, cần xét lại phần còn lại. */
function isShrunk([s, e]: [number, number], length: number): boolean {
  return s > 0 || e < length;
}

/**
 * Tải ảnh vào đối tượng HTMLImageElement
 */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Phân tích ảnh phác thảo toàn trang và tự động tách các ô panel.
 */
export async function detectPanelsFromSketchImage(
  imageSource: string | File,
  options: PanelDetectionOptions = {},
): Promise<PanelDetectionResult> {
  let objectUrl: string | null = null;
  let imageUrl = '';

  if (typeof imageSource === 'string') {
    imageUrl = imageSource;
  } else {
    objectUrl = URL.createObjectURL(imageSource);
    imageUrl = objectUrl;
  }

  try {
    const img = await loadImage(imageUrl);
    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) {
      throw new Error(translate('artist.panelDetection.canvasContextError'));
    }

    // Lấy mẫu giữ nguyên tỉ lệ ảnh, không phóng to ảnh nhỏ.
    const scale = Math.min(1, MAX_SAMPLE_SIDE / Math.max(naturalW, naturalH));
    const sampleW = Math.max(1, Math.round(naturalW * scale));
    const sampleH = Math.max(1, Math.round(naturalH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = sampleW;
    canvas.height = sampleH;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error(translate('artist.panelDetection.canvasContextError'));
    }

    // Nền trắng để vùng trong suốt của PNG không bị coi là mực đen.
    // Màu dữ liệu truyện, không thuộc bộ UI.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, sampleW, sampleH);
    ctx.drawImage(img, 0, 0, sampleW, sampleH);
    const { data } = ctx.getImageData(0, 0, sampleW, sampleH);
    const lum = rgbaToLuminance(data, sampleW * sampleH);

    const boxes = detectPanelsFromLuminance(lum, sampleW, sampleH, {
      readingDirection: options.readingDirection,
    });

    const panels: DetectedPanelBox[] = boxes.map((b, idx) => ({
      panelNumber: idx + 1,
      readingOrder: idx + 1,
      ...b,
      borderless: false,
    }));
    return {
      panels,
      detectedCount: panels.length,
      method: 'gutter-analysis',
      imageWidth: naturalW,
      imageHeight: naturalH,
    };
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

type NormalizedBox = {
  x: number;
  y: number;
  w: number;
  h: number;
  corners?: Array<{ x: number; y: number }>;
};

/** Cắt một ô từ ảnh đã tải; trả về Blob PNG (nhẹ hơn chuỗi data URL, không chặn luồng chính). */
function cropLoadedImage(img: HTMLImageElement, box: NormalizedBox): Promise<Blob> {
  const canvas = document.createElement('canvas');

  // Tính tọa độ pixel thực tế trên ảnh gốc
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;

  const sx = Math.max(0, Math.floor(box.x * naturalW));
  const sy = Math.max(0, Math.floor(box.y * naturalH));
  const sw = Math.min(naturalW - sx, Math.max(1, Math.floor(box.w * naturalW)));
  const sh = Math.min(naturalH - sy, Math.max(1, Math.floor(box.h * naturalH)));

  canvas.width = sw;
  canvas.height = sh;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return Promise.reject(new Error(translate('artist.panelDetection.canvasContextError')));
  }

  // Khung cắt xéo: chỉ giữ phần trong đa giác, ngoài để trong suốt (không dính khung bên cạnh).
  if (box.corners && box.corners.length >= 3) {
    ctx.beginPath();
    box.corners.forEach((c, i) => {
      if (i === 0) ctx.moveTo(c.x * sw, c.y * sh);
      else ctx.lineTo(c.x * sw, c.y * sh);
    });
    ctx.closePath();
    ctx.clip();
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error(translate('artist.panelDetection.canvasContextError'))),
      'image/png',
    ),
  );
}

/**
 * Cắt nhiều ô tranh từ ảnh phác thảo toàn trang, chỉ tải ảnh một lần. Mỗi ô thành một ảnh
 * độc lập (object URL của Blob PNG). Phần tử là null nếu ô đó cắt lỗi.
 * Người gọi chịu trách nhiệm URL.revokeObjectURL khi bỏ ảnh.
 */
export async function cropImagesByBoundingBoxes(
  imageUrl: string,
  boxes: NormalizedBox[],
): Promise<Array<string | null>> {
  const img = await loadImage(imageUrl);
  return Promise.all(
    boxes.map(async (box) => {
      try {
        return URL.createObjectURL(await cropLoadedImage(img, box));
      } catch (err) {
        console.warn('Lỗi cắt tranh cho khung:', err);
        return null;
      }
    }),
  );
}
