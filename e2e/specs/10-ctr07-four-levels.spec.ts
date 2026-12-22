import { expect, test, type Frame, type Locator, type Page } from '@playwright/test';
import {
  CTR07,
  ctr07Screenshot,
  expectedTodos,
  getNotifications,
  loginAs,
  openMyWork,
  seedPassword,
  type Ctr07Account,
  type Ctr07Notification,
  type ExpectedTodo,
} from '../fixtures/ctr07';

test.skip(
  !process.env.CTR07_E2E,
  'CTR-07 acceptance runs only on the panelforge_ctr07 test DB (set CTR07_E2E=1)',
);

if (process.env.CTR07_E2E) seedPassword();

const { workspaces: WS, series: SERIES, chapters: CHAPTER, accounts: ACCOUNT } = CTR07;
const writerRoleLabel = /Biên kịch|Writer/i;
const openWriterLabel = /Mở trình soạn kịch bản|Open script editor/i;
const softExpect = expect.configure({ soft: true });
const productionPath = (ws: string, series: string) =>
  `/workspaces/${ws}/series/${series}/production`;
const overviewPath = (ws: string, series: string) => `/workspaces/${ws}/series/${series}/overview`;

async function ready(page: Page, testId: string): Promise<Locator> {
  const root = page.getByTestId(testId);
  await expect(root).toBeVisible({ timeout: 15_000 });
  await expect(root).not.toHaveAttribute('aria-busy', 'true', { timeout: 15_000 });
  return root;
}

async function enterStudio(page: Page, workspaceId: string): Promise<void> {
  await page.getByTestId(`my-studio-${workspaceId}`).getByRole('button').click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${workspaceId}/?$`));
  await ready(page, 'contributor-studio-overview');
}

async function enterSeries(page: Page, seriesId: string): Promise<void> {
  await page.getByTestId(`studio-series-${seriesId}`).getByRole('button').click();
  await expect(page).toHaveURL(new RegExp(`/series/${seriesId}/overview`));
  await ready(page, 'contributor-series-overview');
}

async function enterChapter(page: Page, chapterId: string): Promise<void> {
  await page
    .getByTestId(`chapter-row-${chapterId}`)
    .getByRole('rowheader')
    .getByRole('link')
    .click();
  await expect(page).toHaveURL(new RegExp(`/production\\?[^#]*chapter=${chapterId}`));
  await expect(page.locator('[data-testid$="chapter-production"]')).toBeVisible();
}

async function walkLevels(
  page: Page,
  role: Ctr07Account,
  workspaceId: string,
  seriesId: string,
  chapterId: string,
): Promise<void> {
  await loginAs(page, CTR07.accounts[role]);
  await expect(page).toHaveURL(/\/my-work(?:\?|$)/);
  await ready(page, 'my-work-list');
  await ctr07Screenshot(page, role, 1);
  await enterStudio(page, workspaceId);
  await ctr07Screenshot(page, role, 2);
  await enterSeries(page, seriesId);
  await ctr07Screenshot(page, role, 3);
  await enterChapter(page, chapterId);
  await ctr07Screenshot(page, role, 4);
}

const filter = (todos: ExpectedTodo[], scope: Partial<ExpectedTodo>) =>
  todos.filter((todo) =>
    (Object.keys(scope) as Array<keyof ExpectedTodo>).every((key) => todo[key] === scope[key]),
  );

const todoArticles = (root: Locator) => root.locator('article[data-testid^="my-todo-"]');

async function accountTodoCount(page: Page): Promise<number> {
  return todoArticles(await ready(page, 'my-work-list')).count();
}

async function studioTodoCount(page: Page): Promise<number> {
  const root = await ready(page, 'studio-todos');
  const visible = await todoArticles(root).count();
  const seeAll = page.getByTestId('studio-todos-see-all');
  if (visible >= 8 && (await seeAll.isVisible().catch(() => false))) {
    await seeAll.click();
    return accountTodoCount(page);
  }
  return visible;
}

async function seriesTodoCount(page: Page): Promise<number> {
  return todoArticles(await ready(page, 'panel-my-todos')).count();
}

async function chapterCardTodoCount(page: Page): Promise<number> {
  const badge = page.getByTestId('chapter-my-work-count');
  // The frame supports both a chapter dropdown and chapter cards.
  return Number(
    (await badge.textContent({ timeout: 5_000 }).catch(() => null))?.match(/\d+/)?.[0] ?? 0,
  );
}

function softCount(scope: string, actual: number, expected: number): void {
  expect.soft(actual, `${scope}: on-screen=${actual}, API=${expected}`).toBe(expected);
}

async function gotoProduction(page: Page, ws: string, sid: string, cid: string, tab?: string) {
  const query = new URLSearchParams({ chapter: cid });
  if (tab) query.set('tab', tab);
  await page.goto(`${productionPath(ws, sid)}?${query}`);
  await expect(page.locator('[data-testid$="chapter-production"]')).toBeVisible({
    timeout: 15_000,
  });
}

async function selectTab(page: Page, tab: string): Promise<void> {
  const locator = page.locator(`[role="tab"][id$="-segtab-${tab}"]`);
  await locator.click();
  await expect(locator).toHaveAttribute('aria-selected', 'true');
}

async function expectBackToChapter(
  page: Page,
  ws: string,
  sid: string,
  cid: string,
  tab: string,
): Promise<void> {
  await expect(page.getByTestId('focus-workspace-layout')).toBeVisible({ timeout: 15_000 });
  if (tab === 'letter' || tab === 'loc') {
    await page
      .getByTestId('letterer-desk')
      .getByRole('button', { name: /Thoát bàn chữ|Exit lettering desk/i })
      .click();
  } else {
    const backLink = page.getByTestId('focus-series-link');
    await expect(backLink).toHaveAttribute('href', new RegExp(`/production\\?[^#]*chapter=${cid}`));
    await backLink.click();
  }
  await expect(page).toHaveURL(new RegExp(`${productionPath(ws, sid).replaceAll('/', '\\/')}\\?`));
  const url = new URL(page.url());
  expect(url.pathname).toBe(productionPath(ws, sid));
  expect(url.searchParams.get('chapter')).toBe(cid);
  const active = page.locator(`[role="tab"][id$="-segtab-${tab}"]`);
  await expect(active).toHaveAttribute('aria-selected', 'true');
}

/** Spec V3 §13: Writer luôn quay lại Tổng quan series từ trình soạn. */
async function expectBackToSeries(page: Page, ws: string, sid: string): Promise<void> {
  const overview = `/workspaces/${ws}/series/${sid}/overview`;
  const backLink = page.getByTestId('focus-series-link');
  await expect(backLink).toHaveAttribute('href', overview, { timeout: 15_000 });
  await backLink.click();
  await expect(page).toHaveURL(new RegExp(`${overview}$`));
}

test.describe('CASES §2 · C1 four levels', () => {
  test('C1-W writer walks levels 1→4', async ({ page }) => {
    await walkLevels(page, 'writer', WS.toei, SERIES.onePiece, CHAPTER.onePiece1);
  });

  test('C1-A artist walks levels 1→4', async ({ page }) => {
    await walkLevels(page, 'artist', WS.toei, SERIES.dragonball, CHAPTER.dragonball7);
  });

  test('C1-L letterer walks levels 1→4', async ({ page }) => {
    await walkLevels(page, 'letterer', WS.toei, SERIES.dragonball, CHAPTER.dragonball1);
  });
});

test.describe('CASES §3 · C2 todo counts', () => {
  test('C2-W writer Toei count agrees at levels 1, 2 and 3', async ({ page }) => {
    const todos = await expectedTodos(ACCOUNT.writer);
    const toei = filter(todos, { workspaceId: WS.toei });
    await openMyWork(page, ACCOUNT.writer);
    await page.goto(`/my-work?studio=${WS.toei}`);
    softCount('C2-W level 1 Toei', await accountTodoCount(page), toei.length);
    await page.goto(`/workspaces/${WS.toei}`);
    softCount('C2-W level 2 Toei', await studioTodoCount(page), toei.length);
    let total = 0;
    for (const sid of [SERIES.dragonball, SERIES.naruto, SERIES.onePiece]) {
      await page.goto(overviewPath(WS.toei, sid));
      const expected = filter(toei, { seriesId: sid }).length;
      const actual = await seriesTodoCount(page);
      softCount(`C2-W level 3 ${sid}`, actual, expected);
      total += actual;
    }
    softCount('C2-W sum of series', total, toei.length);
  });

  test('C2-W4 writer One Piece count agrees with its chapter frames', async ({ page }) => {
    const expected = filter(await expectedTodos(ACCOUNT.writer), { seriesId: SERIES.onePiece });
    await openMyWork(page, ACCOUNT.writer);
    await page.goto(overviewPath(WS.toei, SERIES.onePiece));
    softCount('C2-W4 One Piece overview', await seriesTodoCount(page), expected.length);
    let sum = 0;
    const chapterTodos = expected.filter((todo) => todo.chapterId);
    for (const cid of [...new Set(chapterTodos.map((todo) => todo.chapterId))]) {
      await gotoProduction(page, WS.toei, SERIES.onePiece, cid);
      const actual = await chapterCardTodoCount(page);
      softCount(`C2-W4 chapter ${cid}`, actual, filter(expected, { chapterId: cid }).length);
      sum += actual;
    }
    softCount('C2-W4 sum of chapter frames', sum, chapterTodos.length);
  });

  test('C2-A artist account count equals Toei plus KomaForge', async ({ page }) => {
    const todos = await expectedTodos(ACCOUNT.artist);
    await openMyWork(page, ACCOUNT.artist);
    softCount('C2-A account', await accountTodoCount(page), todos.length);
    let sum = 0;
    for (const ws of [WS.toei, WS.komaForge]) {
      await page.goto(`/workspaces/${ws}`);
      const actual = await studioTodoCount(page);
      softCount(`C2-A studio ${ws}`, actual, filter(todos, { workspaceId: ws }).length);
      sum += actual;
    }
    softCount('C2-A studio sum', sum, todos.length);
  });

  test('C2-A3 artist Toei count equals Dragonball plus One Piece plus Naruto', async ({ page }) => {
    const todos = filter(await expectedTodos(ACCOUNT.artist), { workspaceId: WS.toei });
    await openMyWork(page, ACCOUNT.artist);
    await page.goto(`/workspaces/${WS.toei}`);
    softCount('C2-A3 Toei overview', await studioTodoCount(page), todos.length);
    let sum = 0;
    for (const sid of [SERIES.dragonball, SERIES.onePiece, SERIES.naruto]) {
      await page.goto(overviewPath(WS.toei, sid));
      const actual = await seriesTodoCount(page);
      softCount(`C2-A3 series ${sid}`, actual, filter(todos, { seriesId: sid }).length);
      sum += actual;
    }
    softCount('C2-A3 series sum', sum, todos.length);
  });

  test('C2-A4 artist Dragonball count equals all chapter frames', async ({ page }) => {
    const todos = filter(await expectedTodos(ACCOUNT.artist), { seriesId: SERIES.dragonball });
    await openMyWork(page, ACCOUNT.artist);
    await page.goto(overviewPath(WS.toei, SERIES.dragonball));
    softCount('C2-A4 Dragonball overview', await seriesTodoCount(page), todos.length);
    let sum = 0;
    const chapterTodos = todos.filter((todo) => todo.chapterId);
    for (const cid of [...new Set(chapterTodos.map((todo) => todo.chapterId))]) {
      await gotoProduction(page, WS.toei, SERIES.dragonball, cid);
      const actual = await chapterCardTodoCount(page);
      softCount(`C2-A4 chapter ${cid}`, actual, filter(todos, { chapterId: cid }).length);
      sum += actual;
    }
    softCount('C2-A4 chapter sum', sum, chapterTodos.length);
  });

  test('C2-L letterer count agrees across account, Toei and series', async ({ page }) => {
    const todos = await expectedTodos(ACCOUNT.letterer);
    await openMyWork(page, ACCOUNT.letterer);
    softCount('C2-L account', await accountTodoCount(page), todos.length);
    await page.goto(`/workspaces/${WS.toei}`);
    softCount(
      'C2-L Toei overview',
      await studioTodoCount(page),
      filter(todos, { workspaceId: WS.toei }).length,
    );
    let sum = 0;
    for (const sid of [SERIES.dragonball, SERIES.onePiece]) {
      await page.goto(overviewPath(WS.toei, sid));
      const actual = await seriesTodoCount(page);
      softCount(`C2-L series ${sid}`, actual, filter(todos, { seriesId: sid }).length);
      sum += actual;
    }
    softCount('C2-L series sum', sum, filter(todos, { workspaceId: WS.toei }).length);
  });

  test('C2-L4 letterer Dragonball count equals all chapter frames', async ({ page }) => {
    const todos = filter(await expectedTodos(ACCOUNT.letterer), { seriesId: SERIES.dragonball });
    await openMyWork(page, ACCOUNT.letterer);
    await page.goto(overviewPath(WS.toei, SERIES.dragonball));
    softCount('C2-L4 Dragonball overview', await seriesTodoCount(page), todos.length);
    let sum = 0;
    for (const cid of [...new Set(todos.map((todo) => todo.chapterId))]) {
      await gotoProduction(page, WS.toei, SERIES.dragonball, cid);
      const actual = await chapterCardTodoCount(page);
      softCount(`C2-L4 chapter ${cid}`, actual, filter(todos, { chapterId: cid }).length);
      sum += actual;
    }
    softCount('C2-L4 chapter sum', sum, todos.length);
  });

  test('C2-badge sidebar badges agree with studio and series screens', async ({
    browser,
    baseURL,
  }) => {
    for (const role of ['writer', 'artist', 'letterer'] as const) {
      const todos = await expectedTodos(CTR07.accounts[role]);
      const context = await browser.newContext({ baseURL });
      try {
        const page = await context.newPage();
        await openMyWork(page, CTR07.accounts[role]);
        for (const [ws, sid] of [
          [WS.toei, SERIES.dragonball],
          ...(role === 'artist' ? ([[WS.komaForge, SERIES.twoStudios]] as const) : []),
        ] as const) {
          await page.goto(overviewPath(ws, sid));
          const sidebar = page.getByTestId('app-shell-sidebar');
          const overviewLink = sidebar.locator(`a[href="#${overviewPath(ws, sid)}"]`);
          await expect(overviewLink).toBeVisible();
          const badge = overviewLink.locator('span.tabular-nums');
          await softExpect
            .poll(async () => Number((await badge.allTextContents())[0]?.trim() || 0), {
              message: `C2-badge ${role} ${sid}`,
            })
            .toBe(filter(todos, { seriesId: sid }).length);
        }
      } finally {
        await context.close();
      }
    }
  });
});

async function ctr07Notification(page: Page): Promise<Ctr07Notification> {
  const items = await getNotifications(page);
  const item = items.find(
    (n) => n.chapterId === CHAPTER.twoStudios1 && n.type === 'ScriptCommentAdded',
  );
  expect(item, 'CTR07 ScriptCommentAdded notification exists').toBeTruthy();
  return item!;
}

function assertOneStepCrossStudio(navigations: string[]): void {
  const chooser = /\/series\/[^/]+\/(?:script|artist|letterer)\/?(?:\?|$)|\/workspace\?chapterId=/;
  expect(
    navigations
      .filter((url) => new URL(url).origin === new URL(navigations.at(-1)!).origin)
      .some((url) => chooser.test(url)),
  ).toBe(false);
}

test.describe('CASES §4 · C3 multi-role and multi-studio artist', () => {
  test.beforeEach(async ({ page }) => openMyWork(page, ACCOUNT.artist));

  test('C3-1 CTR07 todo has KomaForge, Writer and writer desk target', async ({ page }) => {
    const row = page
      .locator('article[data-testid^="my-todo-"]')
      .filter({ hasText: 'CTR07 Hai Studio' });
    await expect(row).toContainText(/KomaForge/i);
    await expect(row).toContainText(writerRoleLabel);
    await row.locator('[data-testid^="my-todo-open-"]').click();
    await expect(page).toHaveURL(
      new RegExp(
        `/workspaces/${WS.komaForge}/series/${SERIES.twoStudios}/script/editor\\?chapterId=${CHAPTER.twoStudios1}`,
      ),
    );
  });

  test('C3-2 studio breadcrumb switches from Toei to KomaForge at the same level', async ({
    page,
  }) => {
    await page.goto(`/workspaces/${WS.toei}`);
    await page.getByTestId('studio-switcher-trigger').click();
    await page.getByTestId(`studio-option-${WS.komaForge}`).click();
    await expect(page).toHaveURL(new RegExp(`/workspaces/${WS.komaForge}/?$`));
    const series = await ready(page, 'studio-my-series');
    await expect(series.getByTestId(`studio-series-${SERIES.twoStudios}`)).toBeVisible();
    await expect(
      series.locator(
        '[data-testid^="studio-series-"]:not([data-testid^="studio-series-role-"]):not([data-testid^="studio-series-bar-"])',
      ),
    ).toHaveCount(1);
  });

  test('C3-3 CTR07 series resolves the Writer role and writer block', async ({ page }) => {
    await page.goto(overviewPath(WS.komaForge, SERIES.twoStudios));
    await expect(page.getByTestId('my-series-role')).toContainText(writerRoleLabel);
    await expect(page.getByTestId(`my-todo-script-${CHAPTER.twoStudios1}`)).toBeVisible();
  });

  test('C3-4 series breadcrumb only switches within the current studio', async ({ page }) => {
    await gotoProduction(page, WS.toei, SERIES.dragonball, CHAPTER.dragonball7);
    await page.getByTestId('series-switcher-trigger').click();
    const menu = page.getByTestId('series-switcher-menu');
    await expect(menu.getByTestId(`series-option-${SERIES.onePiece}`)).toBeVisible({
      timeout: 15_000,
    });
    await expect(menu.getByTestId(`series-option-${SERIES.twoStudios}`)).toHaveCount(0);
    await menu.getByTestId(`series-option-${SERIES.onePiece}`).click();
    await expect(page).toHaveURL(
      new RegExp(`/workspaces/${WS.toei}/series/${SERIES.onePiece}/production`),
    );
  });

  test('C3-5 role-specific chapter frame changes from Artist to Writer', async ({ page }) => {
    await gotoProduction(page, WS.toei, SERIES.dragonball, CHAPTER.dragonball7);
    await expect(page.locator('[role="tab"][id$="-segtab-work"]')).toContainText(/Vẽ/i);
    await expect(page.getByTestId('author-work-tab')).not.toContainText(openWriterLabel);
    await gotoProduction(page, WS.komaForge, SERIES.twoStudios, CHAPTER.twoStudios1);
    await expect(page.locator('[role="tab"][id$="-segtab-work"]')).toContainText(/Viết kịch bản/i);
    await expect(page.getByTestId('author-work-tab')).toContainText(openWriterLabel);
  });

  test('C3-6 bell notification deep-links across studios in one step', async ({ page }) => {
    await page.goto(overviewPath(WS.toei, SERIES.dragonball));
    const notification = await ctr07Notification(page);
    const navigations: string[] = [];
    page.on(
      'framenavigated',
      (frame) => frame === page.mainFrame() && navigations.push(frame.url()),
    );
    await page.getByTestId('notification-bell').click();
    await page.getByTestId(`notification-${notification.id}`).click();
    await expect(page).toHaveURL(
      new RegExp(
        `${productionPath(WS.komaForge, SERIES.twoStudios).replaceAll('/', '\\/')}\\?[^#]*chapter=${CHAPTER.twoStudios1}`,
      ),
    );
    assertOneStepCrossStudio(navigations);
  });

  test('C3-7 notification center deep-links across studios in one step', async ({ page }) => {
    const notification = await ctr07Notification(page);
    await page.goto('/notifications');
    const navigations: string[] = [];
    page.on(
      'framenavigated',
      (frame) => frame === page.mainFrame() && navigations.push(frame.url()),
    );
    await page.getByTestId(`notification-center-item-${notification.id}`).click();
    await expect(page).toHaveURL(
      new RegExp(
        `${productionPath(WS.komaForge, SERIES.twoStudios).replaceAll('/', '\\/')}\\?[^#]*chapter=${CHAPTER.twoStudios1}`,
      ),
    );
    assertOneStepCrossStudio(navigations);
  });

  test('C3-8 Toei assignment notification opens the Artist studio context', async ({ page }) => {
    await page.goto(`/workspaces/${WS.komaForge}`);
    const items = await getNotifications(page, 20);
    const item = items.find(
      (n) => n.type === 'AssignmentAssigned' && n.chapterId !== CHAPTER.twoStudios1,
    );
    expect(item, 'a Toei AssignmentAssigned notification exists').toBeTruthy();
    await page.getByTestId('notification-bell').click();
    await page.getByTestId(`notification-${item!.id}`).click();
    await expect(page).toHaveURL(
      new RegExp(`/workspaces/${WS.toei}/series/.+/(?:production|artist/desk)`),
    );
  });
});

async function openFirstDesk(page: Page, pattern: RegExp): Promise<void> {
  await page.getByTestId('author-work-tab').getByRole('button', { name: pattern }).first().click();
  await expect(page.getByTestId('focus-workspace-layout')).toBeVisible({ timeout: 15_000 });
}

test.describe('CASES §5 · C4 desk return paths', () => {
  test('C4-W writer desk returns to One Piece Ch.1 work tab', async ({ page }) => {
    await openMyWork(page, ACCOUNT.writer);
    await gotoProduction(page, WS.toei, SERIES.onePiece, CHAPTER.onePiece1);
    await openFirstDesk(page, openWriterLabel);
    await expectBackToSeries(page, WS.toei, SERIES.onePiece);
  });

  test('C4-W2 artist Writer desk returns to CTR07 Ch.1', async ({ page }) => {
    await openMyWork(page, ACCOUNT.artist);
    await page.goto(
      `/workspaces/${WS.komaForge}/series/${SERIES.twoStudios}/script/editor?chapterId=${CHAPTER.twoStudios1}`,
    );
    await expectBackToSeries(page, WS.komaForge, SERIES.twoStudios);
  });

  test('C4-A artist desk returns to Dragonball Ch.7 work tab', async ({ page }) => {
    await openMyWork(page, ACCOUNT.artist);
    await gotoProduction(page, WS.toei, SERIES.dragonball, CHAPTER.dragonball7);
    await openFirstDesk(page, /Mở bàn vẽ|Open drawing desk|Open desk at page/i);
    await expectBackToChapter(page, WS.toei, SERIES.dragonball, CHAPTER.dragonball7, 'work');
  });

  test('C4-A2 artist grid cell desk returns to Dragonball Ch.7 grid tab', async ({ page }) => {
    await openMyWork(page, ACCOUNT.artist);
    await gotoProduction(page, WS.toei, SERIES.dragonball, CHAPTER.dragonball7, 'grid');
    await selectTab(page, 'grid');
    await page.getByRole('table').locator('a[href*="/artist/desk"]').first().click();
    await expectBackToChapter(page, WS.toei, SERIES.dragonball, CHAPTER.dragonball7, 'grid');
  });

  test('C4-L letterer desk returns to Dragonball Ch.9 letter tab', async ({ page }) => {
    await openMyWork(page, ACCOUNT.letterer);
    await gotoProduction(page, WS.toei, SERIES.dragonball, CHAPTER.dragonball9, 'letter');
    await page
      .getByRole('tabpanel')
      .getByRole('button', { name: /Mở bàn chữ|Open lettering desk/i })
      .first()
      .click();
    await expectBackToChapter(page, WS.toei, SERIES.dragonball, CHAPTER.dragonball9, 'letter');
  });

  test('C4-T translation desk returns to Dragonball Ch.1 loc tab', async ({ page }) => {
    await openMyWork(page, ACCOUNT.letterer);
    await gotoProduction(page, WS.toei, SERIES.dragonball, CHAPTER.dragonball1, 'loc');
    await selectTab(page, 'loc');
    await page
      .getByRole('tabpanel')
      .getByRole('button', { name: /Mở bàn dịch|Open translation desk/i })
      .first()
      .click();
    await expectBackToChapter(page, WS.toei, SERIES.dragonball, CHAPTER.dragonball1, 'loc');
  });

  // CTR-06 #4 (FE trungkien 04c60f21): V2 chooser routes redirect once via `toContributorChapter(tab)`:
  // script → tab=script, artist → work, letterer → letter, workspace → grid (chapter/chapterId kept).
  test('C4-V2 legacy chooser routes redirect once to production', async ({ browser }) => {
    const cases = [
      [ACCOUNT.writer, WS.toei, SERIES.onePiece, CHAPTER.onePiece1, 'workspace', 'grid'],
      [ACCOUNT.artist, WS.toei, SERIES.dragonball, CHAPTER.dragonball7, 'artist', 'work'],
      [ACCOUNT.artist, WS.toei, SERIES.dragonball, CHAPTER.dragonball7, 'workspace', 'grid'],
      [ACCOUNT.letterer, WS.toei, SERIES.dragonball, CHAPTER.dragonball1, 'letterer', 'letter'],
      [ACCOUNT.letterer, WS.toei, SERIES.dragonball, CHAPTER.dragonball1, 'workspace', 'grid'],
    ] as const;
    const pages = new Map<string, Page>();
    for (const [email, ws, sid, cid, route, tab] of cases) {
      let page = pages.get(email);
      if (!page) {
        page = await (await browser.newContext()).newPage();
        await openMyWork(page, email);
        pages.set(email, page);
      }
      const legacy = `/workspaces/${ws}/series/${sid}/${route}?chapterId=${cid}`;
      const navigations: string[] = [];
      const current = page;
      const record = (frame: Frame) => {
        if (frame === current.mainFrame()) navigations.push(frame.url());
      };
      page.on('framenavigated', record);
      await page.goto(legacy);
      await expect(page).toHaveURL(
        new RegExp(`${productionPath(ws, sid).replaceAll('/', '\\/')}\\?[^#]*chapter=${cid}`),
      );
      page.off('framenavigated', record);
      const final = new URL(page.url());
      expect.soft(final.searchParams.get('tab'), `${route} → tab`).toBe(tab);
      const intermediate = navigations.filter(
        (url) => !url.includes(`/${route}?`) && !url.includes('/production?'),
      );
      expect.soft(intermediate, `${route}: no intermediate route`).toEqual([]);
    }
    for (const p of pages.values()) await p.context().close();
  });
});
