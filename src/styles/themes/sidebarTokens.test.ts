import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import before from './__fixtures__/sidebar-colors-before.json';
import { parseRules, readKit, THEMES_DIR, type TokenMap } from './kitTokens';

const sidebarCss = readFileSync(resolve(THEMES_DIR, '..', 'modules/sidebar-theme.css'), 'utf8');
const sidebarRules = parseRules(sidebarCss, /--sb-[\w-]+/).filter(({ selectors }) =>
  selectors.some((s) => s.startsWith('.pf-sidebar')),
);
const nonColorVars = new Set(['--sb-ease', '--sb-resize', '--sb-fade']);
const kit = readKit('v2.css');

function resolveValue(value: string, tokens: TokenMap, chain: string[] = []): string {
  return value.replace(/var\(\s*(--[\w-]+)\s*\)/g, (_, name: string) => {
    if (chain.includes(name) || !Object.hasOwn(tokens, name)) {
      throw new Error('Cannot resolve ' + [...chain, name].join(' -> '));
    }
    return resolveValue(tokens[name], tokens, [...chain, name]);
  });
}

describe('sidebar theme tokens', () => {
  it('backs every --sb-* colour variable with a v2 kit token', () => {
    for (const rule of sidebarRules) {
      for (const [name, value] of Object.entries(rule.vars)) {
        if (nonColorVars.has(name)) continue;
        expect(value, `${rule.selectors.join(', ')} ${name}`).toMatch(
          /^var\(--studio-sb-[\w-]+\)$/,
        );
        const token = value.match(/^var\((--studio-sb-[\w-]+)\)$/)![1];
        expect(kit.light, token).toHaveProperty(token);
        expect(kit.dark, token).toHaveProperty(token);
      }
    }
  });

  it.each(['light', 'dark'] as const)(
    'preserves the original sidebar colours in %s mode',
    (mode) => {
      const actual: Record<string, Record<string, string>> = {};
      for (const rule of sidebarRules) {
        const selector = rule.selectors.join(', ');
        const resolved: Record<string, string> = {};
        for (const [name, value] of Object.entries(rule.vars)) {
          if (nonColorVars.has(name)) continue;
          resolved[name] = resolveValue(value, kit[mode]);
        }
        if (Object.keys(resolved).length > 0) {
          actual[selector] = resolved;
        }
      }
      expect(actual).toEqual(before);
    },
  );
});
