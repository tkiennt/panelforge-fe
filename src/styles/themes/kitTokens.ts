import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Đọc token --studio-* của từng bộ UI trong styles/themes để test hợp đồng và tương phản.
// Bộ v2 là mặc định nên nằm trên :root; bộ khác nằm dưới :root[data-kit='<tên>'].

export const THEMES_DIR = resolve(process.cwd(), 'src/styles/themes');
export const DEFAULT_KIT = 'v2';

export type TokenMap = Record<string, string>;

export interface KitTokens {
  name: string;
  file: string;
  light: TokenMap;
  dark: TokenMap;
}

const normalizeSelector = (s: string) => s.replace(/\s+/g, ' ').replaceAll('"', "'").trim();

export function parseRules(
  css: string,
  property = /--studio-[\w-]+/,
): { selectors: string[]; vars: TokenMap }[] {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const declaration = new RegExp(
    String.raw`(?:^|;)\s*(${property.source})\s*:\s*([^;]+)(?=;|$)`,
    'g',
  );
  const rules: { selectors: string[]; vars: TokenMap }[] = [];
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const vars: TokenMap = {};
    for (const d of m[2].matchAll(declaration)) vars[d[1]] = d[2].trim();
    rules.push({ selectors: m[1].split(',').map(normalizeSelector), vars });
  }
  return rules;
}

export function kitSelectors(name: string) {
  const root = name === DEFAULT_KIT ? ':root' : `:root[data-kit='${name}']`;
  return { light: root, dark: `${root}[data-theme='dark']` };
}

export function readKit(file: string): KitTokens {
  const name = file.replace(/\.css$/, '');
  const rules = parseRules(readFileSync(resolve(THEMES_DIR, file), 'utf8'));
  const sel = kitSelectors(name);
  const collect = (selector: string) =>
    Object.assign(
      {},
      ...rules.filter((r) => r.selectors.includes(selector)).map((r) => r.vars),
    ) as TokenMap;
  const light = collect(sel.light);
  return { name, file, light, dark: { ...light, ...collect(sel.dark) } };
}

export function readKits(): KitTokens[] {
  return readdirSync(THEMES_DIR)
    .filter((f) => f.endsWith('.css'))
    .sort()
    .map(readKit);
}
