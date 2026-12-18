import fs from 'fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { STUDIO, api, call, knownBug, login, open, scriptLines, type Role } from '../fixtures/col';

/**
 * TASK-95 (wv3-e2e): the Writer V3 script flow fixes on the real stack (API :5045, FE :5173).
 * Decimal chapters, renumber N2 warning, Q21-V3 draft entries on submit, MK-5 label and grouped
 * notifications, RDS-V42 recall confirm, MK-7 grouped comments, delete-only-empty, RDS-V23 frozen label.
 */
test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);

const SHOTS = 'D:/FPT-STUDY/10_FALL-2026/SEP490/_scratch/e2e-wv3';
const RUN = Date.now().toString(36);
const SPEAKER = `Bà Tư ${RUN}`;
const THREAD = `Lá thư chưa gửi ${RUN}`;

const ids: { series?: string; ch1?: string; ch25?: string; ch3?: string; entry?: string } = {};
const listUrl = () => `/workspaces/${STUDIO}/series/${ids.series}/script/editor`;
const editorUrl = (chapterId = ids.ch1) => `${listUrl()}?chapterId=${chapterId}`;
const poolUrl = () => `/workspaces/${STUDIO}/series/${ids.series}/script-pool`;

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
}

async function withRole<T>(browser: Browser, who: Role, fn: (p: Page) => Promise<T>) {
  const ctx = await browser.newContext();
  try {
    const p = await ctx.newPage();
    await login(p, who);
    return await fn(p);
  } finally {
    await ctx.close();
  }
}

type Chapter = {
  id: string;
  chapterNumber: number;
  status: string;
  scriptStatus?: string;
  lastSubmittedVersionId?: string | null;
};
const chapter = (page: Page, id = ids.ch1) => api<Chapter>(page, 'get', `/chapters/${id}`);

/**
 * BE-WV3-1: the backend writes the decimal ChapterNumber without `:0.##`, so titles read "Chương 1.00".
 * Backend fix, outside the TASK-95 frontend work: the case stays an expected failure until it lands.
 */
function expectTitle(actual: string, expected: string, file: string) {
  const bug = actual === expected.replace(/Chương 1$/, 'Chương 1.00');
  knownBug(bug, `BE-WV3-1 notification title "${actual}": ChapterNumber needs :0.## in ${file}`);
  test.fail(bug, 'BE-WV3-1 decimal chapter number in notification title');
  expect(actual).toBe(expected);
}

/** Creates a chapter from the script list modal and returns the POST body and the new id. */
async function createChapterInUi(page: Page, number: string) {
  await open(page, listUrl());
  await page.getByTestId('create-chapter-btn').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('create-chapter-number').fill(number);
  const posted = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith(`/series/${ids.series}/chapters`),
  );
  await dialog.getByRole('button', { name: 'Tạo chương', exact: true }).click();
  const res = await posted;
  expect(res.ok(), await res.text()).toBeTruthy();
  return {
    body: res.request().postDataJSON() as { chapterNumber: number },
    id: ((await res.json()) as { id: string }).id,
  };
}

/** The shared focus header's submit button ("Gửi duyệt"). */
const submitBtn = (page: Page) => page.getByRole('button', { name: 'Gửi duyệt', exact: true });
const confirmDialog = (page: Page, title: string | RegExp) =>
  page.getByRole('dialog').filter({ hasText: title });

/** Header "Gửi duyệt" then confirm; waits for POST script/submit. */
async function submitInEditor(page: Page) {
  await expect(submitBtn(page)).toBeEnabled({ timeout: 15_000 });
  await submitBtn(page).click();
  const dialog = confirmDialog(page, /Gửi duyệt/);
  await expect(dialog).toBeVisible();
  const sent = page.waitForResponse(
    (r) =>
      r.request().method() === 'POST' && r.url().endsWith(`/chapters/${ids.ch1}/script/submit`),
  );
  await dialog.getByRole('button', { name: 'Gửi duyệt', exact: true }).click();
  const res = await sent;
  expect(res.ok(), await res.text()).toBeTruthy();
}

/** Appends text to the last action/dialogue line of the editor and saves with Ctrl+S. */
async function editAndSave(page: Page, suffix: string) {
  const doc = scriptLines(page);
  await expect(doc).toBeVisible({ timeout: 15_000 });
  await doc.locator('[data-el="dialogue"]').last().click();
  await page.keyboard.press('End');
  await page.keyboard.type(suffix);
  const saved = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && r.url().endsWith(`/chapters/${ids.ch1}/script`),
  );
  await page.keyboard.press('Control+s');
  const res = await saved;
  expect(res.ok(), await res.text()).toBeTruthy();
}

test('0. Setup: Producer creates a Series and adds Writer and Editor to its crew', async ({
  page,
}) => {
  await login(page, 'producer');
  ids.series = (
    await api<{ id: string }>(page, 'post', `/workspaces/${STUDIO}/series`, {
      title: `E2E WV3 ${RUN}`,
      genre: 'Đời thường',
    })
  ).id;
  const candidates = await api<{ userId: string; email: string }[]>(
    page,
    'get',
    `/series/${ids.series}/members/candidates`,
  );
  for (const [email, role] of [
    ['writer@panelforge.com', 'Writer'],
    ['editor@panelforge.com', 'Editor'],
  ]) {
    const user = candidates.find((c) => c.email === email);
    expect(user, `${email} is a candidate`).toBeTruthy();
    await api(page, 'post', `/series/${ids.series}/members`, { userId: user!.userId, role });
  }
});

test('1. Decimal chapter: Writer creates Chapter 1 and Chapter 2.5 from the script list', async ({
  page,
}) => {
  await login(page, 'writer');
  const first = await createChapterInUi(page, '1');
  ids.ch1 = first.id;
  expect(first.body.chapterNumber).toBe(1);
  const decimal = await createChapterInUi(page, '2.5');
  ids.ch25 = decimal.id;
  expect(decimal.body.chapterNumber).toBe(2.5);

  await open(page, listUrl());
  await expect(page.getByTestId('script-open-btn-2.5')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('script-open-btn-1')).toBeVisible();
  await shot(page, '01-decimal-chapter-list');
});

test('2. Renumber 2.5 -> 2.7 warns about the thread planned for 2.5; the thread is unchanged', async ({
  page,
}) => {
  await login(page, 'writer');
  const created = await api<{ thread: { id: string; plannedPayoffChapter: number } }>(
    page,
    'post',
    `/series/${ids.series}/story/threads`,
    { title: THREAD, kind: 'Mystery', setup: { chapterId: ids.ch1 }, plannedPayoffChapter: 2.5 },
  );
  const threadId = created.thread.id;
  expect(created.thread.plannedPayoffChapter).toBe(2.5);

  await open(page, listUrl());
  await page.getByTestId('script-renumber-btn-2.5').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByTestId('renumber-chapter-input').fill('2.7');
  const saved = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && r.url().endsWith(`/chapters/${ids.ch25}`),
  );
  await dialog.getByRole('button', { name: 'Lưu số mới' }).click();
  expect((await saved).ok()).toBeTruthy();
  const warning = dialog.getByTestId('renumber-stale-threads');
  await expect(warning).toContainText('Các tuyến sau vẫn trỏ tới số cũ 2.5');
  await expect(warning).toContainText(THREAD);
  await shot(page, '02-renumber-thread-warning');
  await dialog.getByRole('button', { name: 'Đóng' }).last().click();
  await expect(page.getByTestId('script-open-btn-2.7')).toBeVisible();

  const thread = (
    await api<{ id: string; plannedPayoffChapter: number | null; title: string }[]>(
      page,
      'get',
      `/series/${ids.series}/story/threads`,
    )
  ).find((t) => t.id === threadId)!;
  expect(thread).toMatchObject({ title: THREAD, plannedPayoffChapter: 2.5 });
});

test('3. Submit with an undefined draft entry: "Quần chúng" drops it, submit stays enabled (Q21-V3)', async ({
  page,
}) => {
  await login(page, 'writer');
  await open(page, editorUrl());
  const doc = scriptLines(page);
  await expect(doc).toBeVisible({ timeout: 15_000 });
  await shot(page, '03a-editor-empty');
  await doc.click();
  await page.keyboard.type('Chợ quê buổi sớm, sương còn dày.');
  await page.keyboard.press('Enter');
  await page.keyboard.type(`${SPEAKER}: Ai làm rơi lá thư này?`);
  await page.keyboard.press('Enter');
  const saved = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && r.url().endsWith(`/chapters/${ids.ch1}/script`),
  );
  // The editor reloads the chapter cast after a save; the submit dialog reads the draft entry from it.
  const cast = page.waitForResponse(
    (r) => r.request().method() === 'GET' && r.url().endsWith(`/chapters/${ids.ch1}/cast`),
  );
  await page.keyboard.press('Control+s');
  expect((await saved).ok()).toBeTruthy();
  const castDto = (await (await cast).json()) as {
    entities: { name: string; isStub: boolean; isCrowd: boolean }[];
  };
  expect(castDto.entities.filter((e) => e.isStub && !e.isCrowd).map((e) => e.name)).toEqual([
    SPEAKER.toUpperCase(),
  ]);
  await expect(
    doc.locator('[data-el="dialogue"]').filter({ hasText: 'Ai làm rơi lá thư này?' }),
  ).toBeVisible();

  await expect(submitBtn(page)).toBeEnabled({ timeout: 15_000 });
  await submitBtn(page).click();
  const dialog = confirmDialog(page, /Gửi duyệt/);
  const drafts = dialog.getByTestId('submit-draft-entries');
  await expect(drafts).toBeVisible({ timeout: 15_000 });
  const row = drafts.locator('li').filter({ hasText: SPEAKER });
  await expect(row.getByRole('button', { name: 'Định nghĩa' })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Quần chúng' })).toBeVisible();
  await shot(page, '03b-submit-draft-entries');
  await row.getByRole('button', { name: 'Quần chúng' }).click();
  await expect(dialog.locator('li').filter({ hasText: SPEAKER })).toHaveCount(0);
  const confirm = dialog.getByRole('button', { name: 'Gửi duyệt', exact: true });
  await expect(confirm).toBeEnabled();
  await shot(page, '03c-draft-entry-crowd');
  const sent = page.waitForResponse(
    (r) =>
      r.request().method() === 'POST' && r.url().endsWith(`/chapters/${ids.ch1}/script/submit`),
  );
  await confirm.click();
  expect((await sent).ok()).toBeTruthy();
  await expect.poll(async () => (await chapter(page)).scriptStatus).toBe('InReview');
  await shot(page, '03d-submitted-inreview');
});

test('4. While InReview, edit and save: the header button still reads "Gửi duyệt" (MK-5)', async ({
  page,
}) => {
  await login(page, 'writer');
  await open(page, editorUrl());
  await editAndSave(page, ' Ai?');
  await expect(submitBtn(page)).toBeVisible();
  await expect(submitBtn(page)).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Gửi duyệt lại' })).toHaveCount(0);
  await shot(page, '04-inreview-label-gui-duyet');
});

test('5. Recall asks first: "Giữ lại" sends nothing; confirm recalls (pool and editor header, RDS-V42)', async ({
  page,
}) => {
  await login(page, 'writer');
  const recalls: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/recall-script')) recalls.push(r.url());
  });
  // Re-submit the v2 edit from case 4 so the pool shows it.
  await open(page, editorUrl());
  await submitInEditor(page);

  await open(page, poolUrl());
  const row = page.getByTestId(`script-pool-row-${ids.ch1}`);
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.getByRole('button', { name: 'Rút về bản thảo' }).click();
  let dialog = confirmDialog(page, 'Rút Chương 1 về bản thảo?');
  await expect(dialog).toBeVisible();
  await shot(page, '05a-pool-recall-confirm');
  await dialog.getByRole('button', { name: 'Giữ lại' }).click();
  await expect(dialog).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(recalls).toHaveLength(0);
  await expect(row).toBeVisible();

  await row.getByRole('button', { name: 'Rút về bản thảo' }).click();
  dialog = confirmDialog(page, 'Rút Chương 1 về bản thảo?');
  const recalled = page.waitForResponse((r) =>
    r.url().endsWith(`/chapters/${ids.ch1}/recall-script`),
  );
  await dialog.getByRole('button', { name: 'Rút về bản thảo' }).click();
  expect((await recalled).ok()).toBeTruthy();
  await expect.poll(async () => (await chapter(page)).scriptStatus).toBe('Draft');
  await shot(page, '05b-pool-recalled');

  // Same from the editor header after re-submitting.
  await open(page, editorUrl());
  await submitInEditor(page);
  await expect.poll(async () => (await chapter(page)).scriptStatus).toBe('InReview');
  const before = recalls.length;
  await page.getByRole('button', { name: 'Rút về bản thảo' }).first().click();
  dialog = confirmDialog(page, 'Rút Chương 1 về bản thảo?');
  await expect(dialog).toBeVisible();
  await shot(page, '05c-editor-recall-confirm');
  await dialog.getByRole('button', { name: 'Giữ lại' }).click();
  await expect(dialog).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(recalls).toHaveLength(before);
  await page.getByRole('button', { name: 'Rút về bản thảo' }).first().click();
  dialog = confirmDialog(page, 'Rút Chương 1 về bản thảo?');
  const recalled2 = page.waitForResponse((r) =>
    r.url().endsWith(`/chapters/${ids.ch1}/recall-script`),
  );
  await dialog.getByRole('button', { name: 'Rút về bản thảo' }).click();
  expect((await recalled2).ok()).toBeTruthy();
  await expect.poll(async () => (await chapter(page)).scriptStatus).toBe('Draft');
  await shot(page, '05d-editor-recalled');
});

test('6. Two quick re-submits give the Producer ONE unread notification (MK-5)', async ({
  page,
  browser,
}) => {
  await login(page, 'writer');
  await open(page, editorUrl());
  await submitInEditor(page);
  await editAndSave(page, ' Hả?');
  await submitInEditor(page);
  await shot(page, '06a-writer-resubmitted');

  await withRole(browser, 'producer', async (pp) => {
    const list = await api<{
      items: { title: string; chapterId?: string | null; readAt?: string | null }[];
    }>(pp, 'get', '/notifications?unreadOnly=true&pageIndex=1&pageSize=50');
    const mine = list.items.filter((n) => n.chapterId === ids.ch1 && !n.readAt);
    console.log(`[producer unread ch1] ${JSON.stringify(mine.map((n) => n.title))}`);
    expect(mine).toHaveLength(1);
    expectTitle(mine[0].title, 'Writer đã cập nhật bản gửi duyệt Chương 1', 'ScriptSubmitRules.cs');
  });
});

test('7. Two Editor comments give the Writer one "2 góp ý mới trên Chương 1" (MK-7)', async ({
  page,
  browser,
}) => {
  await withRole(browser, 'editor', async (ed) => {
    for (const body of ['Câu thoại cần dấu chấm hỏi rõ hơn.', 'Thêm mô tả sương sớm.'])
      await api(ed, 'post', `/chapters/${ids.ch1}/script-comments`, { body });
  });
  await login(page, 'writer');
  const list = await api<{
    items: { title: string; chapterId?: string | null; readAt?: string | null }[];
  }>(page, 'get', '/notifications?unreadOnly=true&pageIndex=1&pageSize=50');
  const comments = list.items.filter((n) => n.chapterId === ids.ch1 && /góp ý/i.test(n.title));
  console.log(`[writer unread ch1] ${JSON.stringify(comments.map((n) => n.title))}`);
  await open(page, `/workspaces/${STUDIO}`);
  await page.getByTestId('notification-bell').first().click();
  await page.waitForTimeout(800);
  await shot(page, '07-writer-grouped-comments');
  expect(comments).toHaveLength(1);
  expectTitle(comments[0].title, '2 góp ý mới trên Chương 1', 'ScriptCommentFeatures.cs');
});

test('8. "Xoá chương này" only on an empty chapter', async ({ page }) => {
  await login(page, 'writer');
  await open(page, editorUrl());
  await expect(scriptLines(page)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('delete-current-chapter-btn')).toHaveCount(0);
  await shot(page, '08a-ch1-no-delete');

  ids.ch3 = (await createChapterInUi(page, '3')).id;
  await open(page, editorUrl(ids.ch3));
  await expect(scriptLines(page)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('delete-current-chapter-btn')).toHaveText('Xoá chương này');
  await shot(page, '08b-ch3-delete-visible');
});

test('9. After Gate 1 the Writer sees "Kịch bản đã khoá" with a snowflake, read-only (RDS-V23)', async ({
  page,
  browser,
}) => {
  await withRole(browser, 'producer', async (pp) => {
    const ch = await chapter(pp);
    const res = await call(pp, 'post', `/chapters/${ids.ch1}/start-production`, {
      expectedSubmittedVersionId: ch.lastSubmittedVersionId,
    });
    expect(res.ok(), await res.text()).toBeTruthy();
    expect((await chapter(pp)).scriptStatus).toBe('Frozen');
  });

  await login(page, 'writer');
  await open(page, editorUrl());
  const banner = page.getByTestId('script-frozen-banner');
  await expect(banner).toBeVisible({ timeout: 15_000 });
  await expect(banner).toContainText('Kịch bản đã khoá');
  await expect(banner.locator('svg.lucide-snowflake')).toBeVisible();
  await expect(scriptLines(page)).toHaveAttribute('contenteditable', 'false');
  await expect(submitBtn(page)).toHaveCount(0);
  await shot(page, '09-writer-frozen');
});
