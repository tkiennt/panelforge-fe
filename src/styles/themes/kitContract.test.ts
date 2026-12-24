import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { UI_KITS } from '../../app/uiKit';
import { DEFAULT_KIT, parseRules, readKits, THEMES_DIR } from './kitTokens';

// Hợp đồng đổi bộ UI (plan 33 §2A): mọi bộ khai báo đúng bộ tên --studio-* của v2, ở cả sáng và tối,
// và chỉ file trong styles/themes được gán giá trị cho --studio-*. Nhờ vậy thêm một bộ mới
// chỉ là thêm một file, không phải sửa màn nào.

const kits = readKits();
const reference = kits.find((k) => k.name === DEFAULT_KIT)!;
const lightNames = Object.keys(reference.light).sort();
const darkOverrides = Object.keys(reference.dark).filter(
  (n) => reference.dark[n] !== reference.light[n],
);

const cssFilesOutsideThemes = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return p === THEMES_DIR ? [] : cssFilesOutsideThemes(p);
    return e.name.endsWith('.css') ? [p] : [];
  });

describe('UI kit contract', () => {
  it('has the default kit and registers every kit file in UI_KITS', () => {
    expect(reference).toBeDefined();
    expect([...UI_KITS].sort()).toEqual(kits.map((k) => k.name).sort());
  });

  it.each(kits.map((k) => [k.name, k] as const))(
    '%s defines every semantic token in light and dark',
    (_n, kit) => {
      expect(Object.keys(kit.light).sort()).toEqual(lightNames);
      for (const name of darkOverrides)
        expect(kit.dark, `${kit.name} dark ${name}`).toHaveProperty(name);
    },
  );

  it.each(kits.map((k) => [k.name, k] as const))(
    '%s only references tokens that exist',
    (_n, kit) => {
      for (const theme of [kit.light, kit.dark]) {
        for (const value of Object.values(theme)) {
          for (const m of value.matchAll(/var\((--studio-[\w-]+)/g))
            expect(theme).toHaveProperty(m[1]);
        }
      }
    },
  );

  it('keeps literal --studio-* values inside styles/themes only', () => {
    const src = resolve(process.cwd(), 'src');
    const offenders = cssFilesOutsideThemes(src).flatMap((file) =>
      parseRules(readFileSync(file, 'utf8')).flatMap((rule) =>
        Object.entries(rule.vars)
          .filter(([, v]) => !v.startsWith('var('))
          .map(([n]) => `${relative(src, file)} ${n}`),
      ),
    );
    expect(offenders).toEqual([]);
  });
});
