import { describe, expect, it } from 'vitest';
import { readKits } from '../themes/kitTokens';

// Guards the layer/contrast pairs of plan 20 (VHC) §3.3 so a token tweak cannot
// silently drop text below WCAG or flatten the page/card separation again.
// Runs on every UI kit in src/styles/themes, light and dark, except probe: its loud
// magenta/cyan values exist to expose untokenised colour, not to be read (RDS-S11).

type Rgba = [number, number, number, number];

function resolveColor(theme: Record<string, string>, name: string): Rgba {
  let value = theme[`--studio-${name}`];
  for (let i = 0; value?.startsWith('var('); i++) {
    if (i > 5) throw new Error(`Cyclic var for ${name}`);
    value = theme[value.slice(4, -1).trim()];
  }
  if (!value) throw new Error(`Unknown token ${name}`);
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1];
    return [0, 2, 4].map((o) => parseInt(h.slice(o, o + 2), 16)).concat(1) as Rgba;
  }
  const rgba = value.match(/^rgba?\(([^)]+)\)$/);
  if (rgba) {
    const [r, g, b, a = 1] = rgba[1].split(',').map(Number);
    return [r, g, b, a];
  }
  throw new Error(`Unsupported colour ${value} for ${name}`);
}

function over(fg: Rgba, bg: Rgba): Rgba {
  const a = fg[3];
  return [0, 1, 2].map((i) => fg[i] * a + bg[i] * (1 - a)).concat(1) as Rgba;
}

function luminance([r, g, b]: Rgba): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function ratio(theme: Record<string, string>, fg: string, bg: string): number {
  const back = resolveColor(theme, bg);
  const front = over(resolveColor(theme, fg), back);
  const [hi, lo] = [luminance(front), luminance(back)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const themes = readKits()
  .filter((kit) => kit.name !== 'probe')
  .flatMap(
    (kit) =>
      [
        [`${kit.name} light`, kit.light],
        [`${kit.name} dark`, kit.dark],
      ] as const,
  );

describe.each(themes)('studio tokens contrast (%s)', (_name, theme) => {
  it.each(['canvas', 'zone', 'raised', 'turn'])('ink-subtle and accent-text read on %s', (bg) => {
    expect(ratio(theme, 'ink-subtle', bg)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(theme, 'accent-text', bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['canvas', 'zone', 'raised'])('ink-faint icons stay above 3:1 on %s', (bg) => {
    expect(ratio(theme, 'ink-faint', bg)).toBeGreaterThanOrEqual(3);
  });

  it('control border and primary button meet WCAG', () => {
    expect(ratio(theme, 'line-control', 'raised')).toBeGreaterThanOrEqual(3);
    expect(ratio(theme, 'accent-ink', 'action')).toBeGreaterThanOrEqual(4.5);
  });

  it('cards separate from the page and zones', () => {
    // Nền trang sáng là trắng như thẻ (Kiên, 23/12): thẻ tách khỏi trang bằng viền line-card.
    expect(ratio(theme, 'raised', 'zone')).toBeGreaterThanOrEqual(1.1);
    expect(ratio(theme, 'line-card', 'canvas')).toBeGreaterThanOrEqual(1.3);
  });
});
