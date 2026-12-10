import { describe, expect, it } from 'vitest';
import vectors from './__fixtures__/sfx-warp-vectors.json';
import { glyphMaxScale, graphemes, hasGlyphEffects, placeGlyphLine, sfxWarpAt } from './sfxWarp';

const style = { fontFamily: 'Bangers', fontSize: 40 };

describe('sfxWarpAt — cùng vector với BE SfxWarpTests', () => {
  it.each(vectors.cases)('$warp', (c) => {
    for (const g of c.glyphs) {
      const t = sfxWarpAt(c.warp, c.amount, c.taper, g.u, vectors.width, vectors.room);
      expect(Math.abs(t.dy - g.dy)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(t.angleDeg - g.angleDeg)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(t.scale - g.scale)).toBeLessThanOrEqual(0.005);
    }
  });
});

describe('glyph helpers', () => {
  it('keeps combining marks in one grapheme', () => {
    expect(graphemes('A\u0300m')).toEqual(['A\u0300', 'm']);
  });

  it('detects glyph effects only when something bends the line', () => {
    expect(hasGlyphEffects(style)).toBe(false);
    expect(hasGlyphEffects({ ...style, warp: 'arc', warpAmount: 0 })).toBe(false);
    expect(hasGlyphEffects({ ...style, warp: 'arc', warpAmount: 0.4 })).toBe(true);
    expect(hasGlyphEffects({ ...style, skew: 10 })).toBe(true);
  });

  it('counts taper and positive bulge in max scale', () => {
    expect(glyphMaxScale({ ...style, taper: -1 })).toBe(1.5);
    expect(glyphMaxScale({ ...style, warp: 'bulge', warpAmount: -1 })).toBe(1);
  });

  it('places glyphs centred on the anchor with letter spacing', () => {
    const measure = () => 20;
    const placed = placeGlyphLine(
      'ABC',
      100,
      'center',
      '40px x',
      { ...style, letterSpacing: 0.25 },
      80,
      measure,
    );
    // 3 × 20 + 2 × 10 = 80 → bắt đầu ở 60
    expect(placed.map((p) => p.x)).toEqual([70, 100, 130]);
    expect(placed.every((p) => p.dy === 0 && p.scale === 1)).toBe(true);
  });

  it('lifts the middle glyph on an arc (∩) and tilts the ends outward', () => {
    const placed = placeGlyphLine(
      'ABC',
      100,
      'center',
      '40px x',
      { ...style, warp: 'arc', warpAmount: 1 },
      80,
      () => 20,
    );
    expect(placed[1].dy).toBeLessThan(placed[0].dy);
    expect(placed[0].angleDeg).toBeLessThan(0);
    expect(placed[2].angleDeg).toBeGreaterThan(0);
  });

  it('keeps a short word inside the free room and its tilt gentle', () => {
    // 3 glyph × 20 = 60px: độ cong bị chặn bởi 0.1·w = 6px, không phải khoảng trống 80px
    const placed = placeGlyphLine(
      'BÙM',
      100,
      'center',
      '40px x',
      { ...style, warp: 'arc', warpAmount: 1 },
      80,
      () => 20,
    );
    expect(Math.max(...placed.map((p) => Math.abs(p.dy)))).toBeLessThanOrEqual(6);
    expect(Math.max(...placed.map((p) => Math.abs(p.angleDeg)))).toBeLessThan(30);
  });

  it('does not bend a line that already fills the box height', () => {
    const placed = placeGlyphLine(
      'ABC',
      100,
      'center',
      '40px x',
      { ...style, warp: 'wave', warpAmount: 1 },
      0,
      () => 20,
    );
    expect(placed.every((p) => p.dy === 0 && p.angleDeg === 0)).toBe(true);
  });
});
