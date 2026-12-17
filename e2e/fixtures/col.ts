import fs from 'fs';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

/** Shared helpers of the E2E-COL specs (12, 13). Same patterns as 11-v3-p0-flow.spec.ts. */
export const API = process.env.E2E_API_URL ?? 'http://localhost:5045/api';
export const PASSWORD = process.env.E2E_SEED_PASSWORD ?? 'Bnt123#';
export const STUDIO = 'b1000000-0000-0000-0000-000000000001'; // KomaForge Studio: producer, writer, editor, artist
export const SHOTS = 'D:/FPT-STUDY/10_FALL-2026/SEP490/_scratch/e2e-col';
const XHR = { 'X-Requested-With': 'XMLHttpRequest' };

export type Role = 'producer' | 'writer' | 'editor' | 'artist';
// The API allows 10 auth requests per minute per IP: each role signs in through the UI once per file.
const sessions = new Map<Role, Awaited<ReturnType<BrowserContext['cookies']>>>();

export async function login(page: Page, who: Role) {
  const cookies = sessions.get(who);
  if (cookies) {
    await page.context().addCookies(cookies);
    return;
  }
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.locator('#login-email').fill(`${who}@panelforge.com`);
  await page.locator('#login-password').fill(PASSWORD);
  await page.locator('#login-submit-btn').click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 });
  sessions.set(who, await page.context().cookies());
}

export function knownBug(seen: boolean, description: string) {
  if (!seen) return;
  test.info().annotations.push({ type: 'bug', description });
  console.warn(`[known bug] ${description}`);
}

/** Opens a route; works around BUG-3 (role guard shows "Vai trò USER" until a reload). */
export async function open(page: Page, url: string) {
  await page.goto(url);
  const denied = page.getByText('Không có quyền truy cập');
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => undefined);
  if (await denied.isVisible()) {
    knownBug(true, `BUG-3 role guard denied "${url.split('?')[0]}"; reload fixed it`);
    await page.reload();
    await expect(denied).toHaveCount(0, { timeout: 15_000 });
  }
}

export async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

export async function call(
  page: Page,
  method: 'get' | 'post' | 'put',
  path: string,
  data?: unknown,
) {
  return page.request[method](`${API}${path}`, { headers: XHR, data });
}

export async function api<T = unknown>(
  page: Page,
  method: 'get' | 'post' | 'put',
  path: string,
  data?: unknown,
) {
  const res = await call(page, method, path, data);
  const text = await res.text();
  expect(res.ok(), `${method.toUpperCase()} ${path} -> ${res.status()} ${text}`).toBeTruthy();
  return (text ? JSON.parse(text) : undefined) as T;
}

export interface VersionDto {
  id: string;
  versionNumber: number;
  source: 'Save' | 'Restore' | 'Import';
  restoredFromVersionNumber?: number | null;
  submittedAt?: string | null;
}

export const versions = (page: Page, chapterId: string) =>
  api<VersionDto[]>(page, 'get', `/chapters/${chapterId}/script-versions`);

/** The Writer's Personal workspace id; creates it once (COL-01, max 1 per user). */
export async function personalWorkspace(page: Page) {
  const list = await api<{ id: string; kind?: string }[]>(page, 'get', '/workspaces');
  const found = list.find((w) => w.kind === 'Personal');
  if (found) return found.id;
  return (await api<{ id: string }>(page, 'post', '/workspaces/personal', {})).id;
}

export const scriptLines = (page: Page) => page.getByRole('textbox', { name: 'Trang kịch bản' });

/** Ctrl+S in the script editor creates a ScriptVersion (PUT /script). */
export async function saveScript(page: Page, chapterId: string) {
  const saved = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && r.url().endsWith(`/chapters/${chapterId}/script`),
  );
  await scriptLines(page).click();
  await page.keyboard.press('Control+s');
  const res = await saved;
  expect(res.ok(), await res.text()).toBeTruthy();
  return (await res.json()) as { versionNumber: number; created: boolean };
}
