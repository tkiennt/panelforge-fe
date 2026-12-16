import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import before from './__fixtures__/css-colors-before.json';
import { readKit, THEMES_DIR, type TokenMap } from './kitTokens';

type Replacement = { original: string; token: string; mode: 'both' | 'dark' };

const kit = readKit('v2.css');

function resolveValue(value: string, tokens: TokenMap, chain: string[] = []): string {
  return value.replace(/var\(\s*(--[\w-]+)\s*\)/g, (_, name: string) => {
    if (chain.includes(name) || !Object.hasOwn(tokens, name)) {
      throw new Error('Cannot resolve ' + [...chain, name].join(' -> '));
    }
    return resolveValue(tokens[name], tokens, [...chain, name]);
  });
}

function normalizeColor(c: string): string {
  const s = c.trim().toLowerCase().replace(/\s+/g, ' ');
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  if (/^#[0-9a-f]{4}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}${s[4]}${s[4]}`;
  const mRgb = s.match(
    /^rgba?\(\s*(\d+)\s*[,\s]\s*(\d+)\s*[,\s]\s*(\d+)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/,
  );
  if (mRgb) {
    let a: number | undefined;
    if (mRgb[4] !== undefined) {
      a = mRgb[4].endsWith('%') ? parseFloat(mRgb[4]) / 100 : parseFloat(mRgb[4]);
      if (a === 1) a = undefined;
    }
    if (a === undefined) {
      return (
        '#' +
        [mRgb[1], mRgb[2], mRgb[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('')
      );
    }
    return `rgba(${mRgb[1]}, ${mRgb[2]}, ${mRgb[3]}, ${String(a)})`;
  }
  return s;
}

describe('feature CSS token replacements', () => {
  it('resolves every replaced literal to the exact original colour in applicable modes', () => {
    const entries = Object.entries(before as Record<string, Replacement[]>);
    expect(entries.length).toBeGreaterThan(0);

    for (const [relPath, replacements] of entries) {
      const css = readFileSync(resolve(THEMES_DIR, '../../..', relPath), 'utf8');
      for (const { original, token, mode } of replacements) {
        expect(css, `${relPath} -> ${token}`).toContain(`var(${token})`);
        const expected = normalizeColor(original);
        const darkVal = normalizeColor(resolveValue(`var(${token})`, kit.dark));
        expect(darkVal, `${relPath} dark ${token}`).toBe(expected);
        if (mode === 'both') {
          const lightVal = normalizeColor(resolveValue(`var(${token})`, kit.light));
          expect(lightVal, `${relPath} light ${token}`).toBe(expected);
        }
      }
    }
  });
});
