import type { TextStyleDto } from '@/services/element.service';
import type { Measure } from './balloonRender';

/**
 * Dáng chữ SFX (plan 14 §3.2) — bản TS của BE `SfxWarp.cs`, chạy cùng bộ vector
 * `__fixtures__/sfx-warp-vectors.json` (sửa một bên thì sửa cả bên kia).
 * Mỗi grapheme ở vị trí u (0..1 theo bề ngang dòng) vẽ bằng translate(x, y + dy) rotate(angle) skew scale(scale).
 */
export const SFX_WARPS = ['none', 'arc', 'arch', 'wave', 'bulge', 'flag', 'rise'] as const;
export type SfxWarpKind = (typeof SFX_WARPS)[number];

export interface GlyphTransform {
  dy: number;
  angleDeg: number;
  scale: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Độ cong tối đa theo bề ngang dòng: dáng chữ giống nhau dù chữ dài hay ngắn (θ chỉ phụ thuộc A). */
export const SFX_MAX_BEND_OF_WIDTH = 0.1;

/** Khoảng trống dọc mỗi phía của khối chữ trong hộp — dáng chữ không đẩy tâm grapheme ra ngoài khoảng này. */
export const sfxWarpRoom = (boxH: number, textH: number): number => Math.max(0, (boxH - textH) / 2);

/**
 * dy = amp·g(u), θ = atan(amp·g'(u)/w), amp = A·min(room, 0.1·w), g ∈ [−1, 1].
 * Trục y hướng xuống: A > 0 thì `arc` cong lên (∩), `arch` võng xuống (∪), `rise` lên dần sang phải.
 */
export function sfxWarpAt(
  warp: string | null | undefined,
  amount: number,
  taper: number,
  u: number,
  w: number,
  room: number,
): GlyphTransform {
  const a = clamp(amount, -1, 1);
  const taperScale = 1 + clamp(taper, -1, 1) * (u - 0.5);
  if (!warp || warp === 'none' || a === 0 || w <= 0)
    return { dy: 0, angleDeg: 0, scale: taperScale };
  if (warp === 'bulge')
    return { dy: 0, angleDeg: 0, scale: taperScale * (1 + a * 4 * u * (1 - u) * 0.5) };

  const s = Math.sin(2 * Math.PI * u);
  const c = Math.cos(2 * Math.PI * u);
  const [g, dg] =
    warp === 'arc'
      ? [1 - 8 * u * (1 - u), 16 * u - 8]
      : warp === 'arch'
        ? [8 * u * (1 - u) - 1, 8 - 16 * u]
        : warp === 'wave'
          ? [-s, -2 * Math.PI * c]
          : warp === 'flag'
            ? [-1.25 * u * s, -1.25 * (s + 2 * Math.PI * u * c)]
            : warp === 'rise'
              ? [1 - 2 * u, -2]
              : [0, 0];
  const amp = a * Math.min(Math.max(0, room), SFX_MAX_BEND_OF_WIDTH * w);
  return {
    dy: amp * g,
    angleDeg: (Math.atan((amp * dg) / w) * 180) / Math.PI,
    scale: taperScale,
  };
}

/** Chữ phải vẽ theo từng grapheme (có dáng, nghiêng, giãn hoặc to dần) — như BE `TextStyle.HasGlyphEffects`. */
export const hasGlyphEffects = (s?: TextStyleDto | null): boolean =>
  !!s &&
  ((!!s.warp && s.warp !== 'none' && !!s.warpAmount) || !!s.skew || !!s.letterSpacing || !!s.taper);

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

/** Tách grapheme: chữ có dấu tổ hợp vẫn là một khối. */
export const graphemes = (text: string): string[] =>
  segmenter ? Array.from(segmenter.segment(text), (x) => x.segment) : Array.from(text);

/** Hệ số phóng lớn nhất của một grapheme, để đo tràn theo hộp sau biến dạng. */
export function glyphMaxScale(s: TextStyleDto): number {
  const taper = 1 + Math.abs(s.taper ?? 0) / 2;
  const bulge = s.warp === 'bulge' ? 1 + Math.max(0, s.warpAmount ?? 0) / 2 : 1;
  return taper * bulge;
}

const fontPx = (font: string) => Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 24);

function advances(line: string, font: string, s: TextStyleDto, measure: Measure): number[] {
  const gs = graphemes(line);
  const spacing = (s.letterSpacing ?? 0) * fontPx(font);
  return gs.map((g, i) => measure(g, font) + (i < gs.length - 1 ? spacing : 0));
}

/** Đo bề ngang dòng có giãn chữ và phóng lớn nhất — dùng cho ngắt dòng/tràn như BE. */
export const glyphMeasure =
  (s: TextStyleDto, measure: Measure): Measure =>
  (text, font) =>
    advances(text, font, s, measure).reduce((a, b) => a + b, 0) * glyphMaxScale(s);

export interface PlacedGlyph extends GlyphTransform {
  text: string;
  /** Tâm grapheme theo trục ngang, cùng hệ toạ độ với anchorX. */
  x: number;
}

/** Đặt từng grapheme của một dòng quanh điểm neo (căn như textAlign); `room` = sfxWarpRoom(hộp, khối chữ). */
export function placeGlyphLine(
  line: string,
  anchorX: number,
  align: 'left' | 'center' | 'right',
  font: string,
  s: TextStyleDto,
  room: number,
  measure: Measure,
): PlacedGlyph[] {
  const gs = graphemes(line);
  const adv = advances(line, font, s, measure);
  const lineW = adv.reduce((a, b) => a + b, 0);
  const spacing = (s.letterSpacing ?? 0) * fontPx(font);
  const startX =
    align === 'left' ? anchorX : align === 'right' ? anchorX - lineW : anchorX - lineW / 2;
  let x = 0;
  return gs.map((g, i) => {
    const glyphW = adv[i] - (i < gs.length - 1 ? spacing : 0);
    const cx = x + glyphW / 2;
    x += adv[i];
    const t = sfxWarpAt(
      s.warp,
      s.warpAmount ?? 0,
      s.taper ?? 0,
      lineW > 0 ? cx / lineW : 0.5,
      lineW,
      room,
    );
    return { text: g, x: startX + cx, ...t };
  });
}
