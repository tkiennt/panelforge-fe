import { expect, test, type Page } from '@playwright/test';
import { api, login, open, saveScript, scriptLines, shot, versions } from '../fixtures/col';

/**
 * TASK-94.7 (E2E-COL) flow 1: the Writer writes alone in a Personal workspace (spec V3 §15.1 steps 1-2,
 * COL-01, COL-16, VER-1). Real stack: API :5045, FE :5173. Steps share data, so the file runs serially.
 */
test.describe.configure({ mode: 'serial' });
test.setTimeout(120_000);

const RUN = Date.now().toString(36);
const TITLE = `COL1 Gió Bấc ${RUN}`;
const RENAMED = `COL1 Gió Bấc Đổi Tên ${RUN}`;
const ARC = 'Phần mở đầu';
const THREAD = 'Lá thư không người gửi';
const ENTRY = 'Bà Tư bán nước';
const V1_LINE = 'Chợ cá lúc rạng sáng, sương còn đọng trên mái tôn.';
const V2_LINE = 'Một lá thư rơi khỏi giỏ cá của bà Tư.';

const ids: { ws?: string; series?: string; chapter?: string } = {};
const seriesPath = (tab: string) => `/workspaces/${ids.ws}/series/${ids.series}/${tab}`;
const editorUrl = () => `${seriesPath('script/editor')}?chapterId=${ids.chapter}`;

async function shotN(page: Page, name: string) {
  await shot(page, `flow1-${name}`);
}

test('1. Writer clicks "Viết riêng" and lands on the Writer dashboard', async ({ page }) => {
  await login(page, 'writer');
  const personal = async () =>
    (await api<{ id: string; kind: string }[]>(page, 'get', '/workspaces')).find(
      (w) => w.kind === 'Personal',
    )?.id;
  const existing = await personal();
  await open(page, '/workspaces');
  const btn = page.getByTestId('write-alone-btn').first();
  if (existing) {
    // Rerun on the same database: the button is offered only while the Writer has no Personal space.
    await expect(page.getByRole('heading', { name: 'Không gian làm việc', level: 1 })).toBeVisible({
      timeout: 15_000,
    });
    await expect(btn).toHaveCount(0);
    await open(page, `/workspaces/${existing}`);
  } else {
    await expect(btn).toBeVisible({ timeout: 15_000 });
    await btn.click();
  }
  // An existing Personal space opens its own overview (PersonalWorkspaceOverview); a new one lands on /writer.
  await expect(page).toHaveURL(existing ? new RegExp(`/workspaces/${existing}$`) : /\/writer$/, {
    timeout: 15_000,
  });
  ids.ws = await personal();
  expect(ids.ws).toBeTruthy();
  await shotN(page, '01-personal-overview');
});

test('2-3. Writer creates a series and renames it through COL-16', async ({ page }) => {
  await login(page, 'writer');
  await open(page, '/writer');
  await page.getByRole('button', { name: 'Tạo Series', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tên Series').fill(TITLE);
  const created = page.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/workspaces\/[^/]+\/series$/.test(r.url()),
  );
  await dialog.getByRole('button', { name: 'Tạo Series' }).click();
  const res = await created;
  expect(res.ok(), await res.text()).toBeTruthy();
  ids.series = (await res.json()).id;
  await shotN(page, '02-series-created');

  await open(page, seriesPath('overview'));
  await page.getByTestId('series-header-edit-basics').click();
  const edit = page.getByTestId('edit-series-basics-dialog');
  await expect(edit).toBeVisible();
  await edit.getByTestId('series-basics-title').fill(RENAMED);
  await edit.getByTestId('series-basics-save').click();
  await expect(edit).toHaveCount(0);
  await expect(
    page.getByTestId('series-header').getByRole('heading', { name: RENAMED }),
  ).toBeVisible();
  expect((await api<{ title: string }>(page, 'get', `/series/${ids.series}`)).title).toBe(RENAMED);
  // Sidebar and breadcrumb read the App copy of the series: they follow the rename, also after a reload.
  const expectShellTitle = async () => {
    await expect(page.getByRole('complementary', { name: 'Menu chính' })).toContainText(RENAMED);
    await expect(page.getByRole('banner').first()).toContainText(RENAMED);
  };
  await expectShellTitle();
  await page.reload();
  await expectShellTitle();
  await shotN(page, '03-series-renamed');
});

test('4. Writer creates a chapter, an arc, a thread and a text-only Bible entry', async ({
  page,
}) => {
  await login(page, 'writer');
  await open(page, seriesPath('overview'));
  await page.getByTestId('create-chapter-btn').click();
  const form = page.locator('#script-list-create-chapter-form');
  await form.locator('input[type="number"]').first().fill('1');
  await form.getByPlaceholder(/Khởi đầu mới/).fill('Chợ cá rạng sáng');
  await form.getByTestId('create-chapter-target-pages').fill('8');
  const created = page.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/series\/[^/]+\/chapters$/.test(r.url()),
  );
  await page.getByRole('dialog').getByRole('button', { name: 'Tạo chương', exact: true }).click();
  const res = await created;
  expect(res.ok(), await res.text()).toBeTruthy();
  ids.chapter = (await res.json()).id;
  await expect(page).toHaveURL(new RegExp(`chapterId=${ids.chapter}`));

  await open(page, seriesPath('story'));
  await page.getByRole('button', { name: 'Thêm arc' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tên arc').fill(ARC);
  await dialog.getByLabel('Mục tiêu').fill('Giới thiệu khu chợ và lá thư bí ẩn.');
  await dialog.getByRole('button', { name: 'Lưu' }).click();
  await expect(page.getByRole('region', { name: ARC })).toBeVisible();

  await page.getByRole('button', { name: 'Thêm tuyến' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tên tuyến').fill(THREAD);
  await dialog.getByLabel('Loại tuyến').selectOption('Mystery');
  await dialog
    .getByLabel('Chương thiết lập')
    .selectOption({ label: 'Chương 1 · Chợ cá rạng sáng' });
  await dialog.getByRole('button', { name: 'Lưu' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(THREAD, { exact: true }).first()).toBeVisible();
  await shotN(page, '04-arc-and-thread');

  await open(page, seriesPath('bible'));
  await page.getByTestId('add-bible-entry-btn').first().click();
  dialog = page.getByRole('dialog');
  await dialog.locator('#bible-entity-name').fill(ENTRY);
  await dialog.locator('#bible-entity-category').selectOption('characters');
  await dialog
    .locator('#bible-entity-desc')
    .fill('Bà bán nước đầu chợ, biết hết chuyện của mọi nhà, nói nhỏ nhưng ai cũng nghe.');
  // COL-01: text only. The Writer's add-entry form has no image input in the Personal space.
  await expect(dialog.locator('input[type="file"]')).toHaveCount(0);
  const entry = page.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/bible\/entries$/.test(r.url()),
  );
  await dialog.locator('button[type="submit"]').click();
  const entryRes = await entry;
  expect(entryRes.ok(), await entryRes.text()).toBeTruthy();
  await expect(page.getByText(ENTRY).first()).toBeVisible();
  await shotN(page, '05-bible-text-entry');
});

test('5. Writer writes the script, saves v1, edits and saves v2', async ({ page }) => {
  await login(page, 'writer');
  await open(page, editorUrl());
  const doc = scriptLines(page);
  await expect(doc.locator('[data-el="panel"]').first()).toBeVisible({ timeout: 15_000 });
  await doc.locator('[data-el="panel"]').first().click();
  await page.keyboard.type('Toàn cảnh khu chợ cá ven sông.');
  await page.keyboard.press('Enter');
  await page.keyboard.type(V1_LINE);
  const v1 = await saveScript(page, ids.chapter!);
  expect(v1.versionNumber).toBe(1);
  await shotN(page, '06-script-v1-saved');

  await doc.locator('[data-el="action"]').filter({ hasText: V1_LINE }).last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type(V2_LINE);
  const v2 = await saveScript(page, ids.chapter!);
  expect(v2.versionNumber).toBe(2);
  await shotN(page, '07-script-v2-saved');
});

test('6-7. History shows the v1 to v2 diff; restoring v1 creates v3 "Khôi phục từ v1"', async ({
  page,
}) => {
  await login(page, 'writer');
  await open(page, editorUrl());
  await expect(scriptLines(page).getByText(V2_LINE)).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('open-script-history-btn').click();
  const drawer = page.getByTestId('script-versions-drawer');
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText('v2', { exact: true })).toBeVisible();
  await expect(drawer.getByText('v1', { exact: true })).toBeVisible();
  await shotN(page, '08-history');

  // Clicking v2 shows its changes against its parent v1.
  await drawer.getByText('v2', { exact: true }).click();
  await expect(drawer.getByText(V2_LINE).first()).toBeVisible();
  await shotN(page, '09-diff-v1-v2');
  await drawer.getByRole('button', { name: 'Danh sách phiên bản' }).click();

  const v1 = (await versions(page, ids.chapter!)).find((v) => v.versionNumber === 1)!;
  await drawer.getByText('v1', { exact: true }).click();
  await drawer.getByTestId(`restore-script-version-${v1.id}`).click();
  await expect(drawer.getByText('v3', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(drawer.getByText('Khôi phục từ v1')).toBeVisible();
  const head = (await versions(page, ids.chapter!))[0];
  expect(head).toMatchObject({ versionNumber: 3, source: 'Restore', restoredFromVersionNumber: 1 });
  await expect(scriptLines(page).getByText(V2_LINE)).toHaveCount(0);
  await shotN(page, '10-restored-v3');
});

test('8. Studio-only items are absent in the Personal space', async ({ page }) => {
  await login(page, 'writer');
  await open(page, seriesPath('overview'));
  await expect(page.getByTestId('series-propose')).toBeVisible();
  await expect(page.getByTestId('series-header-work-slots')).toHaveCount(0);
  await expect(page.getByText('Ê-kíp', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('series-header-tab-script-pool')).toHaveCount(0);
  await expect(page.getByText('Kho kịch bản')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Bảng việc' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Bắt đầu sản xuất' })).toHaveCount(0);
  await shotN(page, '11-no-studio-items-series');

  await open(page, `/workspaces/${ids.ws}`);
  await expect(page).toHaveURL(new RegExp(`/workspaces/${ids.ws}$`));
  await expect(page.getByRole('link', { name: 'Bảng việc' })).toHaveCount(0);
  await expect(page.getByText('Ê-kíp', { exact: true })).toHaveCount(0);
  await shotN(page, '12-no-studio-items-overview');

  await open(page, editorUrl());
  await expect(page.getByRole('button', { name: 'Bắt đầu sản xuất' })).toHaveCount(0);

  await open(page, seriesPath('bible'));
  await expect(page.getByText(ENTRY).first()).toBeVisible();
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await shotN(page, '13-bible-no-upload');
});
