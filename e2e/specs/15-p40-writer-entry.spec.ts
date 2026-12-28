import { expect, test } from '@playwright/test';
import {
  api,
  createFirstSeries,
  knownBug,
  login,
  open,
  scriptLines,
  shot,
  signUp,
  sql,
} from '../fixtures/col';

/**
 * Plan 40 A+ P2-7: an account has no role, a reader reaches the writing desk from the reader header, and a
 * Personal workspace has no Gate 1 so the script editor offers no "Gửi duyệt". Needs the test API :5045
 * (E2E_DATABASE) like spec 13.
 */
test.describe.configure({ mode: 'serial' });
test.setTimeout(120_000);

const RUN = Date.now().toString(36);
const ids: { personal?: string; series?: string } = {};

test('1. A reader picks "Đọc truyện", then opens "Bàn viết" in the header and lands on /writer', async ({
  page,
}) => {
  const email = await signUp(page, `Độc giả P40 ${RUN}`, 'writer');
  await page.getByRole('button', { name: 'Đọc truyện', exact: true }).click();
  await expect(page).toHaveURL(/\/catalog$/);
  const desk = page.getByTestId('open-writing-desk');
  await expect(desk).toHaveText('Bàn viết');
  await shot(page, 'p40-01-reader-catalog');
  await desk.click();
  await expect(page).toHaveURL(/\/writer$/, { timeout: 15_000 });
  // BUG-P41-1: the Personal workspace owner is a `Member`, so creating a Series answers 403. Same
  // test-database workaround as spec 13.
  const ownerRole = `from workspace_members m join studio_workspaces w on w.id = m.workspace_id
    join users u on u.id = m.user_id where u.email = '${email}' and w.kind = 'Personal'`;
  const role = sql(`select m.role ${ownerRole}`);
  knownBug(role === 'Member', `BUG-P41-1 new Personal workspace owner has role ${role}`);
  if (role === 'Member')
    sql(`update workspace_members set role = 'Producer' where id in (select m.id ${ownerRole})`);
  ({ personal: ids.personal, series: ids.series } = await createFirstSeries(
    page,
    `P40 Bàn viết ${RUN}`,
  ));
  await shot(page, 'p40-02-writer-desk');
});

test('2. The script editor of a Personal workspace has no "Gửi duyệt"', async ({ page }) => {
  await login(page, 'writer');
  const chapter = await api<{ id: string }>(page, 'post', `/series/${ids.series}/chapters`, {
    chapterNumber: 1,
    title: 'Chương mở đầu',
    targetPageCount: 8,
  });
  // A saved script: in a Studio this chapter could be sent to review.
  await api(page, 'put', `/chapters/${chapter.id}/script`, {
    expectedRevisionId: null,
    pages: [{ number: 1, panels: [{ number: 1, direction: 'Phố đêm, mưa.', lines: [] }] }],
  });
  await open(
    page,
    `/workspaces/${ids.personal}/series/${ids.series}/script/editor?chapterId=${chapter.id}`,
  );
  await expect(scriptLines(page).getByText('Phố đêm, mưa.')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('open-script-history-btn')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gửi duyệt', exact: true })).toHaveCount(0);
  await shot(page, 'p40-03-personal-editor-no-submit');
});
