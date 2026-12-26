import fs from 'fs';
import { execFileSync } from 'child_process';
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

// ---------- Postgres of the test API ----------
const PSQL = 'C:/Program Files/PostgreSQL/18/bin/psql.exe';
let conn: Record<string, string> | undefined;
function testDb() {
  if (conn) return conn;
  const cfg = JSON.parse(
    fs.readFileSync(
      'D:/FPT-STUDY/10_FALL-2026/SEP490/PanelForge_FA26SE251/src/PanelForge.API/appsettings.Development.json',
      'utf8',
    ),
  );
  const parts = Object.fromEntries(
    String(cfg.ConnectionStrings.PostgreSQL)
      .split(';')
      .filter(Boolean)
      .map((kv: string) => {
        const i = kv.indexOf('=');
        return [kv.slice(0, i).trim().toLowerCase(), kv.slice(i + 1).trim()];
      }),
  );
  // Các spec ghi thẳng vào database (trigger, tài khoản thử): chỉ database thử, không bao giờ database dev.
  const database = process.env.E2E_DATABASE;
  if (!database || database === parts.database)
    throw new Error(
      'Đặt E2E_DATABASE là tên database thử mà API :5045 đang dùng (khác database dev).',
    );
  return (conn = { ...parts, database } as Record<string, string>);
}
export function sql(query: string) {
  const db = testDb();
  return execFileSync(
    PSQL,
    [
      '-h',
      db.host ?? 'localhost',
      '-p',
      db.port ?? '5432',
      '-U',
      db.username ?? db['user id'] ?? 'postgres',
      '-d',
      db.database,
      '-v',
      'ON_ERROR_STOP=1',
      '-qAt',
    ],
    // Qua stdin: tham số dòng lệnh trên Windows làm hỏng chữ có dấu.
    {
      input: query,
      env: { ...process.env, PGPASSWORD: db.password, PGCLIENTENCODING: 'UTF8' },
      encoding: 'utf8',
    },
  ).trim();
}

const PIN = '123456';
/**
 * Plan 40 P2-7: signs a new account up through /register and its PIN step. Local has no SMTP, so only
 * POST /auth/register is answered here: it writes the unconfirmed user the handler would have saved, with a known
 * PIN (the seed password's hash, so no password is built here). The PIN goes to the real /auth/verify-email.
 * `as` reuses the session for later `login(page, as)` calls of the same file.
 */
export async function signUp(page: Page, fullName: string, as?: Role) {
  const email = `p40-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}@e2e.test`;
  const name = fullName.replace(/'/g, "''");
  await page.route(/\/auth\/register$/i, async (route) => {
    sql(`insert into users (id, email, password_hash, full_name, is_active, role, is_email_confirmed,
           email_verification_token, email_verification_token_expires_at, two_factor_enabled,
           can_create_studio, created_at, otp_failed_attempts)
         select gen_random_uuid(), '${email}', password_hash, '${name}', true, role, false,
           '${PIN}', now() + interval '15 minutes', false, false, now(), 0
         from users where email = 'writer@panelforge.com'`);
    await route.fulfill({ json: { message: 'Đã gửi mã PIN (E2E, không qua SMTP).' } });
  });
  await page.goto('/register', { waitUntil: 'domcontentloaded' });
  await page.locator('#register-fullname').fill(fullName);
  await page.locator('#register-email').fill(email);
  await page.locator('#register-password').fill(PASSWORD);
  await page.locator('#register-confirm-password').fill(PASSWORD);
  await page.locator('form.auth-register button[type="submit"]').click();
  await page.locator('#register-pin').fill(PIN);
  await page.locator('#register-pin').press('Enter');
  await expect(page).toHaveURL(/\/start$/, { timeout: 20_000 });
  await page.unroute(/\/auth\/register$/i);
  if (as) sessions.set(as, await page.context().cookies());
  return email;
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

/** On /writer: creates the first Series of the Personal workspace with the UI; returns both ids. */
export async function createFirstSeries(page: Page, title: string) {
  await expect(page).toHaveURL(/\/writer$/, { timeout: 15_000 });
  const own = page.getByTestId('writer-series-own');
  await expect(own).toContainText('Tạo Series đầu tiên để bắt đầu viết.', { timeout: 15_000 });
  await own.getByRole('button', { name: 'Tạo Series' }).click();
  const dialog = page.getByTestId('create-personal-series-dialog');
  await dialog.getByLabel('Tên Series').fill(title);
  const created = page.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/workspaces\/[^/]+\/series$/.test(r.url()),
  );
  await dialog.getByRole('button', { name: 'Tạo Series' }).click();
  const res = await created;
  expect(res.ok(), await res.text()).toBeTruthy();
  const series = (await res.json()) as { id: string };
  await expect(dialog).toHaveCount(0);
  await expect(own.getByTestId(`writer-series-${series.id}`)).toContainText(title);
  const personal = /\/workspaces\/([^/]+)\/series$/.exec(res.url())![1];
  return { personal, series: series.id };
}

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
