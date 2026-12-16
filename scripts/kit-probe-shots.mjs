#!/usr/bin/env node
/**
 * ui:probe — Chụp ảnh so sánh từng route ở ?kit=v2 và ?kit=probe (1440x900, light theme).
 *
 *   node scripts/kit-probe-shots.mjs
 *   node scripts/kit-probe-shots.mjs --base http://localhost:5173 --routes /,/catalog,/login
 *   node scripts/kit-probe-shots.mjs --storage ./playwright-auth.json --routes /workspace,/writer
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const readArg = (name, fallback) => {
  const idx = args.indexOf(name);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};

const today = new Date().toISOString().slice(0, 10);
const base = readArg('--base', 'http://localhost:5173');
const outDir = path.resolve(readArg('--out', path.join('..', '_scratch', 'kit-probe', today)));
const storage = readArg('--storage', '');

const DEFAULT_ROUTES = [
  '/',
  '/catalog',
  '/login',
  // Logged-in routes (truyền kèm --storage <file> và --routes):
  // '/workspace',
  // '/producer',
  // '/writer',
  // '/artist',
  // '/letterer',
  // '/editor',
  // '/publisher',
  // '/admin',
];

const routesArg = readArg('--routes', '');
const routes = routesArg
  ? routesArg
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean)
  : DEFAULT_ROUTES;

const slugForRoute = (route) => {
  const cleaned = route.replace(/^\/+|\/+$/g, '').replace(/[^a-zA-Z0-9_-]+/g, '_');
  return cleaned || 'home';
};

const buildUrl = (route, kit) => {
  const url = new URL(route, base);
  url.searchParams.set('kit', kit);
  return url.toString();
};

const escapeHtml = (s) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const pairs = [];

try {
  const contextOptions = { viewport: { width: 1440, height: 900 }, colorScheme: 'light' };
  if (storage) contextOptions.storageState = path.resolve(storage);
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();

  for (const route of routes) {
    const slug = slugForRoute(route);
    const v2File = `${slug}__v2.png`;
    const probeFile = `${slug}__probe.png`;

    for (const [kit, file] of [
      ['v2', v2File],
      ['probe', probeFile],
    ]) {
      await page.goto(buildUrl(route, kit), { waitUntil: 'networkidle' });
      await page.evaluate(() => {
        document.documentElement.removeAttribute('data-theme');
      });
      await page.screenshot({ path: path.join(outDir, file), fullPage: false });
    }

    pairs.push({ route, v2File, probeFile });
  }
} finally {
  await browser.close();
}

const rows = pairs
  .map(
    ({ route, v2File, probeFile }) => `
    <section class="pair">
      <h2><code>${escapeHtml(route)}</code></h2>
      <div class="grid">
        <figure>
          <figcaption>v2 (default)</figcaption>
          <img src="${escapeHtml(v2File)}" alt="${escapeHtml(route)} v2" />
        </figure>
        <figure>
          <figcaption>probe (magenta/cyan)</figcaption>
          <img src="${escapeHtml(probeFile)}" alt="${escapeHtml(route)} probe" />
        </figure>
      </div>
    </section>`,
  )
  .join('\n');

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>UI Kit Probe (${escapeHtml(today)})</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 24px; background: #181512; color: #f4f0e8; }
    h1 { font-size: 20px; margin: 0 0 16px; }
    .pair { margin-bottom: 32px; }
    .pair h2 { font-size: 15px; margin: 0 0 8px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    figure { margin: 0; }
    figcaption { font-size: 12px; margin-bottom: 6px; color: #d6c5b3; }
    img { width: 100%; border: 1px solid #444; display: block; }
  </style>
</head>
<body>
  <h1>UI Kit Probe — ${escapeHtml(base)} (${escapeHtml(today)})</h1>
  ${rows}
</body>
</html>
`;

fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
console.log(`Wrote ${pairs.length} route pair(s) to ${outDir}`);
