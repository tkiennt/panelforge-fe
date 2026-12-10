import { describe, expect, it } from 'vitest';
import { matchPath } from 'react-router-dom';
import * as routePaths from './routePaths';
import { checkRoutes, parseRoutes } from '../../scripts/check-routes.mjs';

/**
 * Luồng kiểm tra đường dẫn FE: mọi hàm build*Url trong routePaths.ts phải trỏ tới route có thật trong routes.tsx,
 * và cây route giữ đúng chốt chặn bảo mật của scripts/check-routes.mjs (route công khai, route studio thiếu cổng vai trò).
 */
const routes = parseRoutes().filter((r) => r.kind !== 'layout' && !r.path.endsWith('*'));

// Tham số mẫu cho builder có tham số tuỳ chọn dạng object hoặc chuỗi con (helper chung gọi không kèm chuỗi con).
const SAMPLE_ARGS: Record<string, unknown[]> = {
  buildWorkspacePath: ['ws-1'],
  buildSeriesPath: ['ws-1', 'se-1'],
  buildRoleChapterReaderUrl: ['writer', 'ws-1', 'se-1', 'ch-1'],
};

const builders = Object.entries(routePaths).filter(
  (e): e is [string, (...args: unknown[]) => string] =>
    e[0].startsWith('build') && typeof e[1] === 'function',
);

const routeFor = (url: string) => {
  const pathname = new URL(url, 'http://localhost').pathname;
  return routes.find((r) => matchPath({ path: r.path, end: true }, pathname));
};

describe('route security ratchet (scripts/check-routes.mjs)', () => {
  it('không có route công khai hay route studio thiếu cổng vai trò ngoài danh sách đã duyệt', () => {
    expect(checkRoutes()).toEqual([]);
  });
});

describe('routePaths builders trỏ tới route có thật', () => {
  it('có builder để kiểm', () => {
    expect(builders.length).toBeGreaterThan(10);
  });

  it.each(builders)('%s', (name, build) => {
    const args =
      SAMPLE_ARGS[name] ?? Array.from({ length: Math.max(build.length, 1) }, (_, i) => `id-${i}`);
    const url = build(...args);
    expect(url.startsWith('/'), `${name} phải trả đường dẫn tuyệt đối, nhận ${url}`).toBe(true);
    expect(
      routeFor(url),
      `${name}(${args.join(', ')}) = ${url} không khớp route nào trong routes.tsx`,
    ).toBeDefined();
  });

  it('LETTERER_DESK_ROUTE là route có thật', () => {
    expect(routes.some((r) => r.path === routePaths.LETTERER_DESK_ROUTE)).toBe(true);
  });
});
