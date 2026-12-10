import { test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * SLA-03: Kiểm tra màn chạy thật bằng Playwright ở 1440×900 và 390×844.
 * Chạy thủ công: npx playwright test e2e/audit --config=playwright.audit.config.ts
 * hoặc: npx playwright test e2e/audit/ui-audit.spec.ts --ignore-snapshots (sau khi tạm bỏ ignore).
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HUB_AUDIT_DIR = path.resolve(__dirname, '../../../panelforge-hub/docs/audit/ui-slop-2026-12');
const SHOTS_DIR = path.join(HUB_AUDIT_DIR, 'shots');
const API_BASE = process.env.VITE_APP_URL || 'http://localhost:5044';
const SEED_PASSWORD = process.env.E2E_SEED_PASSWORD || 'Bnt123#';

interface ScreenTarget {
  id: string;
  role: string;
  name: string;
  url: string;
}

interface ViewportFindings {
  viewport: '1440' | '390';
  finalUrl: string;
  scrollWidth: number;
  clientWidth: number;
  overflowPx: number;
  smallTargets: { count: number; samples: string[] };
  missingNames: { count: number; samples: string[] };
  imgMissingDim: { count: number; samples: string[] };
  lowContrast: { count: number; samples: string[] };
  pageErrors: string[];
  screenshot: string;
}

interface ScreenReport extends ScreenTarget {
  findings: ViewportFindings[];
}

async function loginAs(page: Page, email: string) {
  const res = await page.request.post(`${API_BASE}/api/Auth/login`, {
    data: { email, password: SEED_PASSWORD },
  });
  if (!res.ok()) {
    throw new Error(`Login failed for ${email}: ${res.status()} ${await res.text()}`);
  }
  const data = await res.json();
  const user = data.user;
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.evaluate((u) => {
    localStorage.setItem('user', JSON.stringify(u));
    localStorage.setItem('userRole', String(u?.role || 'USER').toUpperCase());
    localStorage.setItem('pf_app_session_started', 'true');
    localStorage.setItem('pf_remember_device', 'true');
  }, user);
}

async function fetchJson(page: Page, apiPath: string) {
  try {
    const res = await page.request.get(`${API_BASE}${apiPath}`);
    if (!res.ok()) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function discoverSeriesContext(page: Page, preferredRole?: string) {
  const wsData = await fetchJson(page, '/api/workspaces');
  const workspaces: any[] = Array.isArray(wsData) ? wsData : (wsData?.items ?? []);
  for (const w of workspaces) {
    const sData = await fetchJson(page, `/api/workspaces/${w.id}/series`);
    const seriesList: any[] = Array.isArray(sData) ? sData : (sData?.items ?? []);
    if (!seriesList.length) continue;

    let chosenSeries = seriesList[0];
    if (preferredRole) {
      const matched = seriesList.find(
        (s) => String(s.currentUserRole || '').toLowerCase() === preferredRole.toLowerCase(),
      );
      if (matched) chosenSeries = matched;
    }

    const cData = await fetchJson(page, `/api/series/${chosenSeries.id}/chapters`);
    const chapters: any[] = Array.isArray(cData) ? cData : (cData?.items ?? []);
    return {
      workspaceId: w.id as string,
      seriesId: chosenSeries.id as string,
      chapterId: (chapters[0]?.id as string | undefined) ?? undefined,
    };
  }
  if (workspaces[0]) {
    return { workspaceId: workspaces[0].id as string, seriesId: undefined, chapterId: undefined };
  }
  return { workspaceId: undefined, seriesId: undefined, chapterId: undefined };
}

async function measureViewport(
  page: Page,
  screenId: string,
  vp: '1440' | '390',
): Promise<ViewportFindings> {
  const width = vp === '1440' ? 1440 : 390;
  const height = vp === '1440' ? 900 : 844;
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(600);

  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const scrollWidth = doc.scrollWidth;
    const clientWidth = doc.clientWidth;
    const overflowPx = Math.max(0, scrollWidth - clientWidth);

    const isVisible = (el: Element) => {
      const style = window.getComputedStyle(el);
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        parseFloat(style.opacity) === 0
      ) {
        return false;
      }
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };

    const describeEl = (el: Element) => {
      const tag = el.tagName.toLowerCase();
      const testid = el.getAttribute('data-testid');
      const txt = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24);
      const cls = (el.getAttribute('class') || '').split(/\s+/).slice(0, 3).join('.');
      return `${tag}${testid ? `[${testid}]` : ''}${txt ? `("${txt}")` : cls ? `.${cls}` : ''}`;
    };

    // 1. Vùng chạm < 44x44
    const smallTargets: string[] = [];
    let smallTargetCount = 0;
    for (const el of document.querySelectorAll(
      'button, a, [role="button"], input:not([type="hidden"]), select',
    )) {
      if (!isVisible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 44 || r.height < 44) {
        smallTargetCount++;
        if (smallTargets.length < 5) {
          smallTargets.push(`${describeEl(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
        }
      }
    }

    // 2. Nút/link thiếu tên truy cập
    const missingNames: string[] = [];
    let missingNameCount = 0;
    for (const el of document.querySelectorAll('button, a, [role="button"]')) {
      if (!isVisible(el)) continue;
      const aria = (el.getAttribute('aria-label') || '').trim();
      const labelledBy = (el.getAttribute('aria-labelledby') || '').trim();
      const title = (el.getAttribute('title') || '').trim();
      const text = (el.textContent || '').trim();
      const imgAlt = el.querySelector('img[alt]')?.getAttribute('alt')?.trim() || '';
      if (!aria && !labelledBy && !title && !text && !imgAlt) {
        missingNameCount++;
        if (missingNames.length < 5) missingNames.push(describeEl(el));
      }
    }

    // 3. img thiếu width/height hoặc aspect-ratio
    const imgMissingDim: string[] = [];
    let imgMissingDimCount = 0;
    for (const img of document.querySelectorAll('img')) {
      if (!isVisible(img)) continue;
      const hasAttr = img.hasAttribute('width') && img.hasAttribute('height');
      const style = window.getComputedStyle(img);
      const hasAspect = style.aspectRatio && style.aspectRatio !== 'auto';
      if (!hasAttr && !hasAspect) {
        imgMissingDimCount++;
        if (imgMissingDim.length < 5) {
          imgMissingDim.push(
            img.getAttribute('alt') || img.getAttribute('src')?.slice(0, 30) || 'img',
          );
        }
      }
    }

    // 4. Tương phản WCAG AA (4.5 thường, 3.0 chữ lớn >=24px hoặc >=18.66px đậm)
    const parseRgba = (str: string): [number, number, number, number] | null => {
      const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (!m) return null;
      return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
    };

    const blend = (
      fg: [number, number, number, number],
      bg: [number, number, number],
    ): [number, number, number] => {
      const a = fg[3];
      return [
        Math.round(fg[0] * a + bg[0] * (1 - a)),
        Math.round(fg[1] * a + bg[1] * (1 - a)),
        Math.round(fg[2] * a + bg[2] * (1 - a)),
      ];
    };

    const effectiveBg = (el: Element): [number, number, number] => {
      const layers: [number, number, number, number][] = [];
      let cur: Element | null = el;
      while (cur) {
        const bg = parseRgba(window.getComputedStyle(cur).backgroundColor);
        if (bg && bg[3] > 0) layers.push(bg);
        cur = cur.parentElement;
      }
      let rgb: [number, number, number] = [250, 249, 245]; // Studio Paper fallback
      for (let i = layers.length - 1; i >= 0; i--) {
        rgb = blend(layers[i], rgb);
      }
      return rgb;
    };

    const lum = (rgb: [number, number, number]) => {
      const c = rgb.map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };

    const ratio = (a: [number, number, number], b: [number, number, number]) => {
      const l1 = lum(a);
      const l2 = lum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    const lowContrast: string[] = [];
    let lowContrastCount = 0;
    const seenTexts = new Set<string>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const txt = (node.textContent || '').trim();
      if (!txt || txt.length < 2) continue;
      const el = node.parentElement;
      if (!el || !isVisible(el)) continue;
      const style = window.getComputedStyle(el);
      const fgRgba = parseRgba(style.color);
      if (!fgRgba || fgRgba[3] < 0.1) continue;
      const bgRgb = effectiveBg(el);
      const fgRgb =
        fgRgba[3] < 1
          ? blend(fgRgba, bgRgb)
          : ([fgRgba[0], fgRgba[1], fgRgba[2]] as [number, number, number]);
      const cr = ratio(fgRgb, bgRgb);
      const fs = parseFloat(style.fontSize) || 14;
      const fw = parseInt(style.fontWeight, 10) || 400;
      const isLarge = fs >= 24 || (fs >= 18.66 && fw >= 700);
      const threshold = isLarge ? 3.0 : 4.5;
      if (cr < threshold) {
        const key = `${txt.slice(0, 20)}|${cr.toFixed(2)}`;
        if (!seenTexts.has(key)) {
          seenTexts.add(key);
          lowContrastCount++;
          if (lowContrast.length < 5) {
            lowContrast.push(`"${txt.slice(0, 20)}" (${cr.toFixed(2)} < ${threshold})`);
          }
        }
      }
    }

    return {
      scrollWidth,
      clientWidth,
      overflowPx,
      smallTargets: { count: smallTargetCount, samples: smallTargets },
      missingNames: { count: missingNameCount, samples: missingNames },
      imgMissingDim: { count: imgMissingDimCount, samples: imgMissingDim },
      lowContrast: { count: lowContrastCount, samples: lowContrast },
    };
  });

  const shotRel = `shots/${screenId}-${vp}.png`;
  await page.screenshot({ path: path.join(HUB_AUDIT_DIR, shotRel), fullPage: false });

  return {
    viewport: vp,
    finalUrl: page.url(),
    ...metrics,
    pageErrors: [],
    screenshot: shotRel,
  };
}

test('SLA-03: Audit live UI screens across roles at 1440 and 390', async ({ page }) => {
  test.setTimeout(300_000);
  fs.mkdirSync(SHOTS_DIR, { recursive: true });

  const results: ScreenReport[] = [];

  const auditScreens = async (role: string, screens: Omit<ScreenTarget, 'role'>[]) => {
    for (const s of screens) {
      const pageErrors: string[] = [];
      const onErr = (err: Error) => pageErrors.push(err.message);
      page.on('pageerror', onErr);
      try {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto(s.url, { waitUntil: 'domcontentloaded', timeout: 20000 });
        await page
          .waitForFunction(() => !document.body.innerText.includes('Đang tải giao diện...'), {
            timeout: 12000,
          })
          .catch(() => {});
        await page.waitForTimeout(1000);
        const f1440 = await measureViewport(page, s.id, '1440');
        f1440.pageErrors = [...pageErrors];
        const f390 = await measureViewport(page, s.id, '390');
        f390.pageErrors = [...pageErrors];
        results.push({ ...s, role, findings: [f1440, f390] });
      } finally {
        page.off('pageerror', onErr);
      }
    }
  };

  // 1. Guest / Public
  const pubData = await fetchJson(page, '/api/public/series');
  const pubSeries: any[] = Array.isArray(pubData) ? pubData : (pubData?.items ?? []);
  const pubSeriesId = pubSeries[0]?.id;
  let pubChapterId: string | undefined;
  if (pubSeriesId) {
    const pubDetail = await fetchJson(page, `/api/public/series/${pubSeriesId}`);
    pubChapterId = pubDetail?.chapters?.[0]?.id;
  }

  const guestScreens: Omit<ScreenTarget, 'role'>[] = [
    { id: '01-guest-landing', name: 'Landing Page', url: '/' },
    { id: '02-guest-login', name: 'Login', url: '/login' },
    { id: '03-guest-register', name: 'Register', url: '/register' },
    { id: '04-guest-terms', name: 'Terms', url: '/terms' },
    { id: '05-guest-catalog', name: 'Public Catalog', url: '/catalog' },
    { id: '06-guest-pricing', name: 'Pricing', url: '/catalog/pricing' },
  ];
  if (pubSeriesId)
    guestScreens.push({
      id: '07-guest-series-detail',
      name: 'Public Series Detail',
      url: `/catalog/series/${pubSeriesId}`,
    });
  if (pubChapterId)
    guestScreens.push({
      id: '08-guest-reader-chapter',
      name: 'Reader Chapter View',
      url: `/catalog/read/${pubChapterId}`,
    });
  await auditScreens('Guest', guestScreens);

  // 2. Reader
  await loginAs(page, 'reader@panelforge.com');
  await auditScreens('Reader', [
    { id: '09-reader-library', name: 'Reader Library', url: '/catalog/library' },
    { id: '10-reader-wallet', name: 'Reader Wallet', url: '/catalog/wallet' },
    { id: '11-reader-notifications', name: 'Reader Notifications', url: '/catalog/notifications' },
    { id: '12-reader-profile', name: 'Reader Profile', url: '/catalog/profile' },
  ]);

  // 3. Producer + Shared
  await loginAs(page, 'producer@panelforge.com');
  const prodCtx = await discoverSeriesContext(page, 'Producer');
  const prodScreens: Omit<ScreenTarget, 'role'>[] = [
    { id: '13-shared-workspaces', name: 'Workspace List', url: '/workspaces' },
    { id: '14-shared-my-work', name: 'My Work Hub', url: '/my-work' },
    { id: '15-shared-notifications', name: 'Notification Center', url: '/notifications' },
    { id: '16-shared-profile', name: 'User Profile', url: '/profile' },
    { id: '17-producer-resources', name: 'Studio Resources', url: '/workspaces/resources' },
  ];
  if (prodCtx.workspaceId) {
    prodScreens.push(
      {
        id: '18-producer-studio-overview',
        name: 'Studio Overview',
        url: `/workspaces/${prodCtx.workspaceId}`,
      },
      {
        id: '19-producer-studio-board',
        name: 'Studio Task Board',
        url: `/workspaces/${prodCtx.workspaceId}/board`,
      },
      {
        id: '20-producer-studio-schedule',
        name: 'Studio Schedule',
        url: `/workspaces/${prodCtx.workspaceId}/schedule`,
      },
      {
        id: '21-producer-studio-members',
        name: 'Studio Members',
        url: `/workspaces/${prodCtx.workspaceId}/members`,
      },
      {
        id: '22-producer-studio-settings',
        name: 'Studio Settings',
        url: `/workspaces/${prodCtx.workspaceId}/settings`,
      },
      {
        id: '23-producer-studio-revenue',
        name: 'Studio Revenue',
        url: `/workspaces/${prodCtx.workspaceId}/revenue`,
      },
    );
  }
  if (prodCtx.workspaceId && prodCtx.seriesId) {
    prodScreens.push(
      {
        id: '24-producer-series-overview',
        name: 'Producer Series Overview',
        url: `/workspaces/${prodCtx.workspaceId}/series/${prodCtx.seriesId}/overview`,
      },
      {
        id: '25-producer-series-production',
        name: 'Producer Chapter Production',
        url: `/workspaces/${prodCtx.workspaceId}/series/${prodCtx.seriesId}/production`,
      },
      {
        id: '26-producer-series-bible',
        name: 'Producer Series Bible',
        url: `/workspaces/${prodCtx.workspaceId}/series/${prodCtx.seriesId}/bible`,
      },
      {
        id: '27-producer-series-crew',
        name: 'Producer Series Crew',
        url: `/workspaces/${prodCtx.workspaceId}/series/${prodCtx.seriesId}/crew`,
      },
      {
        id: '28-producer-series-ai-images',
        name: 'Producer AI Images',
        url: `/workspaces/${prodCtx.workspaceId}/series/${prodCtx.seriesId}/ai-images`,
      },
      {
        id: '29-producer-series-settings',
        name: 'Producer Series Settings',
        url: `/workspaces/${prodCtx.workspaceId}/series/${prodCtx.seriesId}/settings`,
      },
    );
  }
  await auditScreens('Producer/Shared', prodScreens);

  // 4. Writer
  await loginAs(page, 'writer@panelforge.com');
  const writerCtx = await discoverSeriesContext(page, 'Writer');
  if (writerCtx.workspaceId && writerCtx.seriesId) {
    const wScreens: Omit<ScreenTarget, 'role'>[] = [
      {
        id: '30-writer-series-overview',
        name: 'Writer Series Overview',
        url: `/workspaces/${writerCtx.workspaceId}/series/${writerCtx.seriesId}/overview`,
      },
      {
        id: '31-writer-chapters',
        name: 'Writer Chapter Selection',
        url: `/workspaces/${writerCtx.workspaceId}/series/${writerCtx.seriesId}/production`,
      },
      {
        id: '32-writer-bible',
        name: 'Writer Series Bible',
        url: `/workspaces/${writerCtx.workspaceId}/series/${writerCtx.seriesId}/bible`,
      },
      {
        id: '33-writer-script-editor',
        name: 'Writer Script Editor',
        url: `/workspaces/${writerCtx.workspaceId}/series/${writerCtx.seriesId}/script/editor${writerCtx.chapterId ? `?chapterId=${writerCtx.chapterId}` : ''}`,
      },
    ];
    await auditScreens('Writer', wScreens);
  }

  // 5. Artist
  await loginAs(page, 'artist@panelforge.com');
  const artistCtx = await discoverSeriesContext(page, 'Artist');
  if (artistCtx.workspaceId && artistCtx.seriesId) {
    await auditScreens('Artist', [
      {
        id: '34-artist-series-overview',
        name: 'Artist Series Overview',
        url: `/workspaces/${artistCtx.workspaceId}/series/${artistCtx.seriesId}/overview`,
      },
      {
        id: '35-artist-chapters',
        name: 'Artist Chapter Selection',
        url: `/workspaces/${artistCtx.workspaceId}/series/${artistCtx.seriesId}/production`,
      },
      {
        id: '36-artist-desk',
        name: 'Artist Desk',
        url: `/workspaces/${artistCtx.workspaceId}/series/${artistCtx.seriesId}/artist/desk${artistCtx.chapterId ? `?chapter=${artistCtx.chapterId}` : ''}`,
      },
    ]);
  }

  // 6. Letterer
  await loginAs(page, 'letterer@panelforge.com');
  const letCtx = await discoverSeriesContext(page, 'Letterer');
  if (letCtx.workspaceId && letCtx.seriesId) {
    await auditScreens('Letterer', [
      {
        id: '37-letterer-series-overview',
        name: 'Letterer Series Overview',
        url: `/workspaces/${letCtx.workspaceId}/series/${letCtx.seriesId}/overview`,
      },
      {
        id: '38-letterer-desk',
        name: 'Letterer Desk',
        url: `/workspaces/${letCtx.workspaceId}/series/${letCtx.seriesId}/letterer/desk${letCtx.chapterId ? `?chapter=${letCtx.chapterId}` : ''}`,
      },
    ]);
  }

  // 7. Editor
  await loginAs(page, 'editor@panelforge.com');
  const edCtx = await discoverSeriesContext(page, 'Editor');
  const edScreens: Omit<ScreenTarget, 'role'>[] = [];
  if (edCtx.workspaceId) {
    edScreens.push(
      {
        id: '39-editor-studio-overview',
        name: 'Editor Studio Overview',
        url: `/workspaces/${edCtx.workspaceId}`,
      },
      {
        id: '40-editor-review-queue',
        name: 'Editor Review Queue',
        url: `/workspaces/${edCtx.workspaceId}/review-queue`,
      },
    );
  }
  if (edCtx.workspaceId && edCtx.seriesId) {
    edScreens.push(
      {
        id: '41-editor-series-overview',
        name: 'Editor Series Overview',
        url: `/workspaces/${edCtx.workspaceId}/series/${edCtx.seriesId}/overview`,
      },
      {
        id: '42-editor-ai-studio',
        name: 'Editor AI Studio',
        url: `/workspaces/${edCtx.workspaceId}/series/${edCtx.seriesId}/ai-images`,
      },
    );
    if (edCtx.chapterId) {
      edScreens.push(
        {
          id: '43-editor-script-review',
          name: 'Editor Script Review',
          url: `/workspaces/${edCtx.workspaceId}/series/${edCtx.seriesId}/chapters/${edCtx.chapterId}/script/review`,
        },
        {
          id: '44-editor-review',
          name: 'Editor Chapter Review',
          url: `/workspaces/${edCtx.workspaceId}/series/${edCtx.seriesId}/chapters/${edCtx.chapterId}/review`,
        },
      );
    }
  }
  await auditScreens('Editor', edScreens);

  // 8. Publisher
  await loginAs(page, 'publisher@panelforge.com');
  const pubCtx = await discoverSeriesContext(page);
  const publisherScreens: Omit<ScreenTarget, 'role'>[] = [];
  if (pubCtx.workspaceId) {
    publisherScreens.push(
      {
        id: '45-publisher-catalog',
        name: 'Publisher Studio Catalog',
        url: `/workspaces/${pubCtx.workspaceId}`,
      },
      {
        id: '46-publisher-desk',
        name: 'Publisher Desk',
        url: `/workspaces/${pubCtx.workspaceId}/my-work`,
      },
      {
        id: '47-publisher-revenue',
        name: 'Publisher Revenue',
        url: `/workspaces/${pubCtx.workspaceId}/revenue`,
      },
    );
  }
  if (pubCtx.workspaceId && pubCtx.seriesId) {
    publisherScreens.push({
      id: '48-publisher-series-detail',
      name: 'Publisher Series Detail',
      url: `/workspaces/${pubCtx.workspaceId}/series/${pubCtx.seriesId}/overview`,
    });
  }
  await auditScreens('Publisher', publisherScreens);

  // 9. Admin
  await loginAs(page, 'admin@panelforge.com');
  await auditScreens('Admin', [
    { id: '49-admin-dashboard', name: 'Admin Dashboard', url: '/admin' },
  ]);

  // Xuất JSON + Markdown
  fs.writeFileSync(
    path.join(HUB_AUDIT_DIR, 'audit-results.json'),
    JSON.stringify(results, null, 2),
  );

  const lines = [
    '# SLA-03 · Kết quả đo Playwright tự động (1440×900 & 390×844)',
    '',
    `Ngày chạy: ${new Date().toISOString()} · Tổng số màn đo: ${results.length}`,
    '',
    '| ID | Vai trò | Màn hình | 1440 Overflow | 390 Overflow | 390 Target <44 | Thiếu tên nút | Ảnh thiếu dim | Tương phản <AA (1440/390) |',
    '|---|---|---|---|---|---|---|---|---|',
  ];
  for (const r of results) {
    const f1440 = r.findings.find((f) => f.viewport === '1440')!;
    const f390 = r.findings.find((f) => f.viewport === '390')!;
    lines.push(
      `| ${r.id} | ${r.role} | ${r.name} | ${f1440.overflowPx}px | ${f390.overflowPx}px | ${f390.smallTargets.count} | ${f1440.missingNames.count}/${f390.missingNames.count} | ${f1440.imgMissingDim.count}/${f390.imgMissingDim.count} | ${f1440.lowContrast.count}/${f390.lowContrast.count} |`,
    );
  }
  fs.writeFileSync(path.join(HUB_AUDIT_DIR, 'audit-table.md'), lines.join('\n') + '\n');
});
