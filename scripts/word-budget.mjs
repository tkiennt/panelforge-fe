#!/usr/bin/env node
// Đo số chữ giao diện của từng màn theo trần ở DESIGN_RULES §9.10. Chỉ đọc: mọi lệnh ghi bị chặn.
//
//   npm run copy:budget -- <vai> [regex đường dẫn]     vd: npm run copy:budget -- writer 'overview|story'
//
// Vai: producer, writer, artist, letterer, editor, publisher, admin (tài khoản seed ở máy).
// Cần web và API đang chạy; đổi địa chỉ bằng BASE_URL, API_URL. Thoát mã 1 khi có màn vượt trần.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB = process.env.BASE_URL ?? 'http://localhost:3000';
const API = process.env.API_URL ?? 'http://localhost:5044';
const [role = 'producer', pattern = '.'] = process.argv.slice(2);

const LIMIT = { page: 100, desk: 140, rowLines: 3, repeat: 3 };
const isDesk = (p) => /\/desk|script\/editor|\/review$/.test(p);
const isExempt = (p) => p === '/notifications';

const password =
  process.env.E2E_SEED_PASSWORD ??
  fs
    .readFileSync(path.join(root, 'e2e/fixtures/col.ts'), 'utf8')
    .match(/PASSWORD = [^'\n]*'([^']+)'/)?.[1];
if (!password) throw new Error('Thiếu mật khẩu seed: đặt E2E_SEED_PASSWORD.');

// Chuỗi có {tham số} thành regex; chỉ phần chữ cố định được tính là chữ giao diện.
const exact = [];
const templates = [];
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const collect = (node) => {
  for (const value of Object.values(node)) {
    if (value && typeof value === 'object') collect(value);
    else if (typeof value === 'string') {
      const text = value.trim().replace(/\s+/g, ' ');
      if (!text.includes('{')) exact.push(text);
      else {
        const words = text.replace(/\{[^}]*\}/g, ' ').match(/\p{L}+/gu)?.length ?? 0;
        if (words)
          templates.push([
            `^${text
              .split(/\{[^}]*\}/)
              .map(escape)
              .join('.{0,80}?')}$`,
            words,
          ]);
      }
    }
  }
};
const localeDir = path.join(root, 'src/locales/vi');
for (const file of fs.readdirSync(localeDir).filter((f) => f.endsWith('.json')))
  collect(JSON.parse(fs.readFileSync(path.join(localeDir, file), 'utf8')));
templates.sort((a, b) => b[1] - a[1]);

const measure = ({ exact, templates }) => {
  const known = new Set(exact);
  const rules = templates.map(([source, words]) => [new RegExp(source), words]);
  const count = (s) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  const uiWords = (s) => (known.has(s) ? count(s) : (rules.find(([re]) => re.test(s))?.[1] ?? 0));
  const main = document.querySelector('main') ?? document.body;
  const range = document.createRange();
  const textNodes = (el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const out = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.textContent.trim() && !node.parentElement.closest('.sr-only,option,script,style'))
        out.push(node);
    }
    return out;
  };

  let words = 0;
  const repeats = {};
  const rowLabels = new Set();
  for (const node of textNodes(main)) {
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    if (!box.width || box.top > innerHeight || box.bottom < 0) continue;
    if (!node.parentElement.checkVisibility({ opacityProperty: true })) continue;
    const text = node.textContent.trim().replace(/\s+/g, ' ');
    const n = uiWords(text);
    // Nút giống nhau ở mỗi hàng chỉ tính một lần (ngoại lệ của §9.10).
    const rowButton = node.parentElement.closest('button,a')?.closest('li,tr,article');
    if (!rowButton || !rowLabels.has(text)) words += n;
    if (rowButton) rowLabels.add(text);
    // Nút ở mỗi hàng được lặp; câu có tham số trùng nhau là do dữ liệu.
    if (n > 1 && known.has(text) && !node.parentElement.closest('button,a'))
      repeats[text] = (repeats[text] ?? 0) + 1;
  }

  const rows = [...main.querySelectorAll('li,tbody tr')].filter((el) => {
    const box = el.getBoundingClientRect();
    return box.height > 20 && box.top < innerHeight && !el.querySelector('li,tr');
  });
  const lines = rows.map((row) => {
    const centers = new Set();
    for (const node of textNodes(row)) {
      if (node.parentElement.closest('button')) continue;
      range.selectNodeContents(node);
      for (const box of range.getClientRects())
        if (box.width) centers.add(Math.round((box.top + box.height / 2) / 9));
    }
    return centers.size;
  });
  return { words, rowLines: Math.max(0, ...lines), repeats: Object.entries(repeats) };
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const login = await context.request.post(`${API}/api/Auth/login`, {
  data: { email: `${role}@panelforge.com`, password },
  headers: { 'X-Requested-With': 'XMLHttpRequest' },
});
if (!login.ok()) {
  console.error(`Không đăng nhập được vai ${role}: HTTP ${login.status()}. 429 thì chờ một phút.`);
  await browser.close();
  process.exit(2);
}
const { user } = await login.json();
const list = async (url) => {
  const res = await context.request.get(API + url);
  if (!res.ok()) return [];
  const body = await res.json();
  return Array.isArray(body) ? body : (body.items ?? []);
};

let routes;
if (role === 'admin')
  routes = [
    '',
    '/users',
    '/studios',
    '/plans',
    '/studio-revenue',
    '/transactions',
    '/storage',
    '/ai/providers',
    '/ai/routes',
    '/ai/usage',
    '/audit',
    '/email',
    '/policies',
    '/health',
    '/bank-account',
  ].map((p) => `/admin${p}`);
else {
  routes = [
    '/my-work',
    '/writer',
    '/notifications',
    '/profile',
    '/workspaces',
    '/workspaces/resources',
  ];
  // Lấy series nhiều chương nhất mà vai này tham gia, để màn có đủ dữ liệu.
  let best;
  for (const w of await list('/api/workspaces'))
    for (const s of await list(`/api/workspaces/${w.id}/series`)) {
      const chapters = await list(`/api/series/${s.id}/chapters`);
      const mine = String(s.currentUserRole ?? w.currentUserRole ?? '').toLowerCase() === role;
      const score = chapters.length + (mine ? 1000 : 0);
      if (!best || score > best.score) best = { score, w: w.id, s: s.id, c: chapters[0]?.id };
    }
  if (best) {
    const studio = `/workspaces/${best.w}`;
    const series = `${studio}/series/${best.s}`;
    routes.push(
      ...[
        'overview',
        'my-work',
        'review-queue',
        'schedule',
        'board',
        'members',
        'settings',
        'revenue',
        'revenue/payments',
        'revenue/readers',
      ].map((p) => `${studio}/${p}`),
    );
    routes.push(
      ...['overview', 'story', 'production', 'bible', 'publishing', 'revenue'].map(
        (p) => `${series}/${p}`,
      ),
    );
    if (best.c)
      routes.push(
        `${series}/chapters/${best.c}/review`,
        ...['artist/desk', 'letterer/desk', 'script/editor'].map(
          (p) => `${series}/${p}?chapterId=${best.c}`,
        ),
      );
  }
}
routes = routes.filter((p) => new RegExp(pattern).test(p));

await context.route('**/api/**', (route) =>
  route.request().method() === 'GET' || /refresh/i.test(route.request().url())
    ? route.continue()
    : route.abort(),
);
await context.addInitScript((u) => {
  localStorage.setItem('user', JSON.stringify(u));
  localStorage.setItem('userRole', String(u.role || 'USER').toUpperCase());
  localStorage.setItem('pf_app_session_started', 'true');
  localStorage.setItem('pf_remember_device', 'true');
}, user);

const seen = new Set();
let over = 0;
for (const route of routes) {
  const page = await context.newPage();
  try {
    await page.goto(WEB + route, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForLoadState('networkidle', { timeout: 7000 }).catch(() => {});
    const loaded = await page
      .waitForFunction(
        () => {
          const main = document.querySelector('main') ?? document.body;
          return (
            main.innerText.trim().length > 40 &&
            !main.querySelector('[aria-busy=true],[class*=animate-pulse],[class*=skeleton]')
          );
        },
        null,
        { timeout: 20000 },
      )
      .then(
        () => true,
        () => false,
      );
    await page.waitForTimeout(800);
    const at = new URL(page.url()).pathname;
    if (seen.has(at)) continue;
    seen.add(at);
    const m = await page.evaluate(measure, { exact, templates });
    const limit = isDesk(at) ? LIMIT.desk : LIMIT.page;
    const repeated = m.repeats.filter(([, n]) => n > LIMIT.repeat).sort((a, b) => b[1] - a[1]);
    const issues = isExempt(at)
      ? []
      : [
          !loaded && 'chưa tải xong, số đo chưa tin được',
          m.words > limit && `${m.words}/${limit} chữ`,
          m.rowLines > LIMIT.rowLines && `hàng ${m.rowLines} dòng`,
          ...repeated.slice(0, 3).map(([text, n]) => `lặp ${n}× "${text}"`),
        ].filter(Boolean);
    if (issues.length) over += 1;
    const name = at.replace(/[0-9a-f-]{36}/g, ':id');
    console.log(
      `${issues.length ? 'VƯỢT' : 'ok  '} ${String(m.words).padStart(4)}  ${name}${issues.length ? `  → ${issues.join('; ')}` : ''}`,
    );
  } catch (error) {
    over += 1;
    console.log(
      `LỖI        ${route.replace(/[0-9a-f-]{36}/g, ':id')}  ${error.message.split('\n')[0]}`,
    );
  } finally {
    await page.close();
  }
}
await browser.close();
console.log(`\n${role}: ${seen.size} màn, ${over} màn vượt trần hoặc lỗi.`);
process.exitCode = over ? 1 : 0;
