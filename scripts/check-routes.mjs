/**
 * Luồng kiểm tra route FE (chạy trong CI: `npm run security:routes`).
 *
 * Đọc cây <Route> trong src/app/routes.tsx bằng TypeScript compiler API rồi kiểm:
 *  1. Route công khai (không nằm dưới <PrivateRoute>, không phải redirect) phải nằm trong PUBLIC_ROUTES đã duyệt.
 *  2. Route trong studio (/workspaces/:workspaceId/...) phải có cổng vai trò (guard(...), RequireWorkspaceRole,
 *     AdminRoute, ByRole) hoặc nằm trong STUDIO_ROUTES_WITHOUT_ROLE_GATE đã duyệt.
 * Danh sách là chốt chặn một chiều: thêm route mới thuộc hai loại trên phải review rồi thêm vào đây; route đã gỡ thì xoá dòng.
 * Ẩn giao diện chỉ là UX; quyền thật vẫn kiểm ở API (BE ApiSecurityRatchetTests).
 *
 * `parseRoutes()` được export để test `src/app/routePaths.routes.test.ts` kiểm các hàm build*Url trỏ tới route có thật.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import process from 'node:process';
import ts from 'typescript';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ROUTES_FILE = path.join(ROOT, 'src/app/routes.tsx');

/** Route công khai đã duyệt (khách xem được). */
export const PUBLIC_ROUTES = new Set([
  '/', // landing; đã đăng nhập thì chuyển hướng
  '/terms',
  '/login',
  '/register',
  '/review/invite/:token', // CF5: link xem trước, bảo vệ bằng token
  '/catalog/read/:chapterId', // BR-24: trang khoá do API trả 403
  '/catalog',
  '/catalog/series/:seriesId',
  '/catalog/pricing', // bảng giá gói Studio (API GetStudioPlans công khai)
]);

/** Route studio đã duyệt không cần cổng vai trò (mọi thành viên studio đều được vào; API kiểm quyền chi tiết). */
export const STUDIO_ROUTES_WITHOUT_ROLE_GATE = new Set([
  '/workspaces/:workspaceId', // StudioHome: mọi thành viên studio, nội dung tự chia theo vai trò
]);

const REDIRECT = /(^Navigate$|Redirect$)/;
const AUTH_GATES = new Set(['PrivateRoute']);
const ROLE_GATES = new Set(['guard', 'RequireWorkspaceRole', 'AdminRoute', 'ByRole']);

const tagName = (n) => n.tagName?.getText();

/** Tên các component JSX và hàm được gọi trong một biểu thức. */
function namesIn(node) {
  const names = new Set();
  const visit = (n) => {
    if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) names.add(tagName(n));
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) names.add(n.expression.text);
    ts.forEachChild(n, visit);
  };
  if (node) visit(node);
  return names;
}

/** Thẻ JSX ngoài cùng của element; undefined khi element là biểu thức điều kiện. */
function rootTag(node) {
  let n = node;
  while (n && (ts.isJsxExpression(n) || ts.isParenthesizedExpression(n))) n = n.expression;
  if (!n) return undefined;
  if (ts.isJsxSelfClosingElement(n)) return tagName(n);
  if (ts.isJsxElement(n)) return tagName(n.openingElement);
  return undefined;
}

function attr(opening, name) {
  const a = opening.attributes.properties.find(
    (p) => ts.isJsxAttribute(p) && p.name.getText() === name,
  );
  if (!a) return undefined;
  if (!a.initializer) return true;
  if (ts.isStringLiteral(a.initializer)) return a.initializer.text;
  return a.initializer; // JsxExpression
}

function join(parent, child) {
  if (child === undefined) return parent;
  if (child.startsWith('/')) return child;
  const base = parent.endsWith('/') ? parent : `${parent}/`;
  return (base + child).replace(/\/+/g, '/');
}

/**
 * @returns {{path:string, line:number, kind:'redirect'|'layout'|'page', auth:boolean, roleGate:boolean, conditional:boolean}[]}
 */
export function parseRoutes(file = ROUTES_FILE) {
  const sf = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const routes = [];

  const walkRoute = (el, ctx) => {
    const opening = ts.isJsxElement(el) ? el.openingElement : el;
    const p = attr(opening, 'path');
    const isIndex = attr(opening, 'index') === true;
    const elementExpr = attr(opening, 'element');
    const names = namesIn(typeof elementExpr === 'object' ? elementExpr : undefined);
    const root = rootTag(typeof elementExpr === 'object' ? elementExpr : undefined);
    const full = join(ctx.path, typeof p === 'string' ? p : undefined);
    const next = {
      path: full,
      auth: ctx.auth || [...names].some((n) => AUTH_GATES.has(n)),
      roleGate: ctx.roleGate || [...names].some((n) => ROLE_GATES.has(n)),
    };
    const children = ts.isJsxElement(el)
      ? el.children.filter(
          (c) =>
            (ts.isJsxElement(c) || ts.isJsxSelfClosingElement(c)) &&
            tagName(ts.isJsxElement(c) ? c.openingElement : c) === 'Route',
        )
      : [];
    if ((typeof p === 'string' || isIndex) && elementExpr) {
      routes.push({
        path: full,
        line: sf.getLineAndCharacterOfPosition(el.getStart()).line + 1,
        // Route có con là layout: trang thật nằm ở route con (index hoặc path)
        kind: root && REDIRECT.test(root) ? 'redirect' : children.length ? 'layout' : 'page',
        auth: next.auth,
        roleGate: next.roleGate,
        conditional: !root,
      });
    }
    for (const c of children) walkRoute(c, next);
  };

  const visit = (n) => {
    if (ts.isJsxElement(n) && tagName(n.openingElement) === 'Routes') {
      for (const c of n.children) {
        if (
          (ts.isJsxElement(c) || ts.isJsxSelfClosingElement(c)) &&
          tagName(ts.isJsxElement(c) ? c.openingElement : c) === 'Route'
        ) {
          walkRoute(c, { path: '/', auth: false, roleGate: false });
        }
      }
      return;
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return routes;
}

function diff(actual, reviewed) {
  const a = new Set(actual);
  return {
    added: [...a].filter((x) => !reviewed.has(x)).sort(),
    stale: [...reviewed].filter((x) => !a.has(x)).sort(),
  };
}

export function checkRoutes(routes = parseRoutes()) {
  const problems = [];
  const pages = routes.filter((r) => r.kind === 'page' && r.path !== '/*');

  const pub = diff(
    pages.filter((r) => !r.auth).map((r) => r.path),
    PUBLIC_ROUTES,
  );
  if (pub.added.length)
    problems.push(
      `Route công khai chưa duyệt (thêm <PrivateRoute> hoặc duyệt vào PUBLIC_ROUTES):\n  ${pub.added.join('\n  ')}`,
    );
  if (pub.stale.length)
    problems.push(
      `PUBLIC_ROUTES có route không còn công khai, xoá khỏi danh sách:\n  ${pub.stale.join('\n  ')}`,
    );

  const studio = diff(
    pages
      .filter(
        (r) =>
          r.auth &&
          !r.roleGate &&
          (r.path === '/workspaces/:workspaceId' || r.path.startsWith('/workspaces/:workspaceId/')),
      )
      .map((r) => r.path),
    STUDIO_ROUTES_WITHOUT_ROLE_GATE,
  );
  if (studio.added.length)
    problems.push(
      `Route studio thiếu cổng vai trò (bọc guard([...], ...) hoặc duyệt vào STUDIO_ROUTES_WITHOUT_ROLE_GATE):\n  ${studio.added.join('\n  ')}`,
    );
  if (studio.stale.length)
    problems.push(
      `STUDIO_ROUTES_WITHOUT_ROLE_GATE có route không còn thiếu cổng, xoá khỏi danh sách:\n  ${studio.stale.join('\n  ')}`,
    );

  const seen = new Map();
  for (const r of routes.filter((x) => x.kind !== 'layout')) {
    const k = r.path;
    if (seen.has(k) && r.path !== '/*' && !r.path.endsWith('/*'))
      problems.push(`Route trùng ${k} (dòng ${seen.get(k)} và ${r.line})`);
    seen.set(k, r.line);
  }
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const routes = parseRoutes();
  if (process.argv.includes('--list')) {
    for (const r of routes)
      console.log(
        `${String(r.line).padStart(5)}  ${r.kind.padEnd(8)} auth=${+r.auth} role=${+r.roleGate}  ${r.path}`,
      );
  }
  const problems = checkRoutes(routes);
  if (problems.length) {
    console.error(`✖ Kiểm route: ${problems.length} vấn đề\n\n${problems.join('\n\n')}`);
    process.exit(1);
  }
  console.log(
    `✔ Kiểm route: ${routes.length} route, không có route công khai hay route studio thiếu cổng ngoài danh sách đã duyệt.`,
  );
}
