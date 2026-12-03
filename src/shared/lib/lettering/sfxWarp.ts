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

export function sfxWarpAt(
  warp: string | null | undefined,
  amount: number,
  taper: number,
  u: number,
  w: number,
  h: number,
): GlyphTransform {
  const a = clamp(amount, -1, 1);
  const taperScale = 1 + clamp(taper, -1, 1) * (u - 0.5);
  if (!warp || warp === 'none' || a === 0 || w <= 0) return { dy: 0, angleDeg: 0, scale: taperScale };
  if (warp === 'bulge') return { dy: 0, angleDeg: 0, scale: taperScale * (1 + a * 4 * u * (1 - u) * 0.5) };

  const s = Math.sin(2 * Math.PI * u);
  const c = Math.cos(2 * Math.PI * u);
  const [f, df] =
    warp === 'arc'
      ? [4 * u * (1 - u), 4 - 8 * u]
      : warp === 'arch'
        ? [-4 * u * (1 - u), -(4 - 8 * u)]
        : warp === 'wave'
          ? [s / 2, Math.PI * c]
          : warp === 'flag'
            ? [s * u, s + 2 * Math.PI * u * c]
            : warp === 'rise'
              ? [u - 0.5, 1]
              : [0, 0];
  return {
    dy: a * h * f,
    angleDeg: (Math.atan((a * h * df) / w) * 180) / Math.PI,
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

/** Đặt từng grapheme của một dòng quanh điểm neo (căn như textAlign). */
export function placeGlyphLine(
  line: string,
  anchorX: number,
  align: 'left' | 'center' | 'right',
  font: string,
  s: TextStyleDto,
  boxH: number,
  measure: Measure,
): PlacedGlyph[] {
  const gs = graphemes(line);
  const adv = advances(line, font, s, measure);
  const lineW = adv.reduce((a, b) => a + b, 0);
  const spacing = (s.letterSpacing ?? 0) * fontPx(font);
  const startX = align === 'left' ? anchorX : align === 'right' ? anchorX - lineW : anchorX - lineW / 2;
  let x = 0;
  return gs.map((g, i) => {
    const glyphW = adv[i] - (i < gs.length - 1 ? spacing : 0);
    const cx = x + glyphW / 2;
    x += adv[i];
    const t = sfxWarpAt(s.warp, s.warpAmount ?? 0, s.taper ?? 0, lineW > 0 ? cx / lineW : 0.5, lineW, boxH);
    return { text: g, x: startX + cx, ...t };
  });
}
