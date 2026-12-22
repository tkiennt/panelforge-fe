import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import before from './__fixtures__/legacy-colors-before.json';
import { parseRules, readKit, THEMES_DIR, type TokenMap } from './kitTokens';

const readStyle = (file: string) => readFileSync(resolve(THEMES_DIR, '..', file), 'utf8');
const themeBody = readStyle('index.css')
  .match(/^@theme\s*\{([^{}]*)\}/m)![1]
  .replace(/\/\*[\s\S]*?\*\//g, '');
const themeDeclarations = [...themeBody.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(
  ([, name, value]): [string, string] => [name, value.trim()],
);
const ux = parseRules(readStyle('tokens/lucian-tokens.css'), /--ux-[\w-]+/).flatMap(({ vars }) =>
  Object.entries(vars),
);
const patches = parseRules(readStyle('tokens/studio-tokens.css'), /[\w-]+/)
  .filter(({ selectors }) => selectors[0].startsWith(":root[data-theme='dark']"))
  .map(
    ({ selectors, vars }) =>
      [
        selectors.join(', '),
        Object.fromEntries(
          Object.entries(vars).map(([name, value]) => [
            name,
            value.replace(/\s+/g, ' ').replace(/\( | \)/g, (edge) => edge.trim()),
          ]),
        ),
      ] as const,
  );
const kit = readKit('v2.css');
const paper = parseRules(readStyle('themes/v2.css')).find(({ selectors }) =>
  selectors.includes('.pf-paper-light'),
)!.vars;

const variable = /var\(\s*(--[\w-]+)\s*\)/g;
const approvedColor = /^(?:var\(--studio-[\w-]+\)|transparent|currentColor|inherit)$/i;
const colorLiteral = /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;

function resolveValue(value: string, tokens: TokenMap, chain: string[] = []): string {
  return value.replace(variable, (_, name: string) => {
    if (chain.includes(name) || !Object.hasOwn(tokens, name)) {
      throw new Error('Cannot resolve ' + [...chain, name].join(' -> '));
    }
    return resolveValue(tokens[name], tokens, [...chain, name]);
  });
}

function resolveEntries(entries: [string, string][], tokens: TokenMap) {
  return Object.fromEntries(entries.map(([name, value]) => [name, resolveValue(value, tokens)]));
}

const tailwindColors = themeDeclarations.filter(([name]) => name.startsWith('--color-'));
const tailwindShadows = themeDeclarations.filter(([name]) => name.startsWith('--shadow-'));
const patchValues = patches.flatMap(([, vars]) => Object.entries(vars));

describe('legacy kit colors', () => {
  it('keeps color declarations and references backed by the v2 kit', () => {
    expect(themeBody).not.toMatch(colorLiteral);
    for (const [name, value] of [...tailwindColors, ...ux]) {
      expect(value, name).toMatch(approvedColor);
    }
    for (const [name, value] of tailwindShadows) {
      const lengths = value.replace(variable, '').replace(/-?(?:\d*\.)?\d+(?:px|rem|em)?/g, '');
      expect(lengths, name).toMatch(/^(?:\s|,|inset|none|transparent|currentColor|inherit)*$/i);
    }
    for (const [name, value] of patchValues) {
      const operands = value.match(
        /^color-mix\(in (?:oklab|oklch),\s*(.+?)(?:\s+\d+%)?,\s*(.+?)(?:\s+\d+%)?\)$/,
      );
      for (const color of operands ? operands.slice(1) : [value]) {
        expect(color, name).toMatch(approvedColor);
      }
    }

    for (const [name, value] of [...themeDeclarations, ...ux, ...patchValues]) {
      for (const [, token] of value.matchAll(/var\(\s*(--[\w-]+)/g)) {
        expect(kit.light, name).toHaveProperty(token);
        expect(kit.dark, name).toHaveProperty(token);
      }
    }
  });

  // Captured with git show 631d9a50:<file>. Plain @theme and Lucian aliases
  // compute at the root. The palette reset computes on .pf-paper-light.
  it.each(['light', 'dark'] as const)('preserves the base commit values in %s mode', (mode) => {
    const root = resolveEntries(Object.entries(kit[mode]), kit[mode]);
    const paperScope = { ...root, ...resolveEntries(Object.entries(paper), { ...root, ...paper }) };
    const activePatches = mode === 'dark' ? patches : [];
    expect({
      theme: resolveEntries([...tailwindColors, ...tailwindShadows], root),
      ux: resolveEntries(ux, root),
      patches: Object.fromEntries(
        activePatches.map(([selector, vars]) => [
          selector,
          resolveEntries(
            Object.entries(vars),
            selector.endsWith(' .pf-paper-light') ? paperScope : root,
          ),
        ]),
      ),
      // Tokens added by later kits are allowed; every original value must stay the same.
    }).toMatchObject(before[mode]);
  });
});
