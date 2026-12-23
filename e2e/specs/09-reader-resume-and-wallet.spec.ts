import { expect, test } from '@playwright/test';

const seriesId = 'reader-test-series';
const chapterId = 'reader-test-chapter';
const orderId = 'reader-test-topup';
const priceVnd = 20_000;
const title = 'Reader test series';
const user = {
  id: 'reader-test-user',
  email: 'reader@example.test',
  fullName: 'Reader Test',
  role: 'User',
};
const series = {
  id: seriesId,
  title,
  studioName: 'Test Studio',
  genre: 'Fantasy',
  latestChapterNumber: 1,
};
const summary = { id: chapterId, chapterNumber: 1, title: 'Reader test chapter' };
const image =
  '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900" fill="#a35723"/></svg>';

test.use({
  video: 'off',
  launchOptions: { executablePath: process.env.PANELFORGE_TEST_BROWSER },
});

test.beforeEach(async ({ page }, testInfo) => {
  const paid = testInfo.title.includes('nạp ví');
  const vertical = testInfo.title.includes('webtoon');
  const browse = testInfo.title.includes('bộ lọc');
  const seriesList = browse
    ? [
        'Drama / Strategy',
        'Fantasy',
        'General',
        'Kiếm Hiệp / Action',
        'Mystery / Horror',
        'Shonen / Action',
        'Slice of Life',
      ].map((genre, index) => ({
        ...series,
        id: `catalog-test-${index}`,
        title: `Truyện mẫu ${index + 1}`,
        genre,
        publishedChapterCount: index + 1,
      }))
    : [series];
  let balanceVnd = 0;
  let unlocked = !paid;
  await page.addInitScript((reader) => {
    localStorage.setItem('user', JSON.stringify(reader));
    localStorage.setItem('userRole', 'USER');
    localStorage.setItem('pf_remember_device', 'true');
    sessionStorage.setItem('pf_app_session_started', 'true');
  }, user);
  await page.route('**/reader-test-image/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: image,
    }),
  );
  await page.route(
    (url) => url.pathname.toLowerCase().startsWith('/api/'),
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname.toLowerCase();
      const headers = {
        'access-control-allow-origin': request.headers().origin ?? 'http://localhost:3000',
        'access-control-allow-credentials': 'true',
        'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? '*',
        'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
      };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });

      let data: unknown = [];
      if (path.endsWith('/auth/me')) data = user;
      else if (path.endsWith('/landing-context')) data = { suggestedLanding: 'PublicCatalog' };
      else if (path.endsWith('/catalog/series')) {
        const genre = url.searchParams.get('genre');
        const items = genre ? seriesList.filter((item) => item.genre === genre) : seriesList;
        data = { items, totalCount: items.length, totalPages: 1 };
      } else if (path.endsWith(`/catalog/series/${seriesId}`))
        data = { ...series, chapters: [summary] };
      else if (path.endsWith('/users/me/library'))
        data = {
          history: [
            {
              seriesId,
              chapterId,
              chapterNumber: 1,
              lastPageNumber: 2,
              totalPages: 3,
              language: 'en',
              readAt: new Date().toISOString(),
            },
          ],
        };
      else if (path.endsWith(`/catalog/chapters/${chapterId}`)) {
        const origin = request.headers().origin ?? 'http://localhost:3000';
        data = {
          ...summary,
          seriesId,
          seriesTitle: title,
          language: url.searchParams.get('lang') ?? 'vi',
          readingDirection: vertical ? 'Vertical' : 'LeftToRight',
          isLocked: paid,
          isUnlocked: unlocked,
          priceVnd,
          pages: [1, 2, 3].map((pageNumber) => {
            const available = unlocked || pageNumber === 1;
            return {
              id: `page-${pageNumber}`,
              pageNumber,
              imageUrl: available ? `${origin}/reader-test-image/${pageNumber}.svg` : null,
              isLocked: !available,
              isUnlocked: available,
            };
          }),
        };
      } else if (path.endsWith('/wallet/me')) {
        data = { balanceVnd, transactions: [], unlockedChapterIds: [] };
      } else if (path.endsWith('/wallet/topup')) {
        expect(request.postDataJSON()).toMatchObject({
          amountVnd: priceVnd,
          paymentMethod: 'vietqr',
        });
        data = {
          orderId,
          amountVnd: priceVnd,
          transferContent: 'TEST ONLY',
          isCompleted: false,
          status: 'Pending',
        };
      } else if (path.endsWith(`/wallet/transactions/${orderId}/status`)) {
        balanceVnd = priceVnd;
        data = { orderCode: orderId, amountVnd: priceVnd, isCompleted: true, status: 'Approved' };
      } else if (path.endsWith('/wallet/unlock-chapter')) {
        expect(request.postDataJSON()).toEqual({
          chapterId,
          language: 'en',
          expectedPriceVnd: priceVnd,
        });
        unlocked = true;
        balanceVnd = 0;
        data = { chapterId, balanceVnd, isUnlocked: true };
      }
      await route.fulfill({ headers, json: data });
    },
  );
});

test('Đọc tiếp mở đúng trang và bản tiếng Anh', async ({ page }) => {
  await page.goto('/catalog');
  await page.getByRole('button', { name: 'Đọc tiếp', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/catalog/read/${chapterId}\\?lang=en&page=2$`));
  const secondPage = page.getByRole('img', { name: 'Trang 2', exact: true });
  await expect(secondPage).toBeVisible();
  await expect
    .poll(() => secondPage.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(600);
});

test('Đọc tiếp webtoon mở đúng trang và lưu trang theo vị trí cuộn', async ({ page }) => {
  await page.goto('/catalog');
  await page.getByRole('button', { name: 'Đọc tiếp', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Trang 2', exact: true })).toBeInViewport();
  const thirdPage = page.getByRole('img', { name: 'Trang 3', exact: true });
  await expect
    .poll(() => thirdPage.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(600);
  const saved = page.waitForRequest(
    (request) =>
      request.method() === 'PUT' &&
      request.url().endsWith('/users/me/library/history') &&
      request.postDataJSON().lastPageNumber === 3,
  );
  // Trang đọc chỉ lưu vị trí khi người đọc tự cuộn, nên dùng con lăn chuột thật
  await page.getByRole('main').hover();
  await page.mouse.wheel(0, 5000);
  await saved;
});

test('Quay lại đúng chương và trang sau khi nạp ví bằng dữ liệu test', async ({ page }) => {
  await page.goto('/catalog');
  await page.getByRole('button', { name: 'Đọc tiếp', exact: true }).click();
  await page
    .getByRole('button', { name: /Mở khoá ·/ })
    .first()
    .click();
  await page.getByRole('button', { name: /Nạp thêm/ }).click();
  await expect(page).toHaveURL(/\/catalog\/wallet\?/);
  await page.getByRole('button', { name: 'Tạo mã QR' }).click();
  await expect(page.getByText(/Đã cộng .* vào Ví/)).toBeVisible({ timeout: 12_000 });
  await page.getByRole('link', { name: 'Quay lại chương' }).click();
  await expect(page).toHaveURL(new RegExp(`/catalog/read/${chapterId}\\?lang=en&page=2$`));
  await expect(page.getByText('Hết phần đọc thử').first()).toBeInViewport();
  await page
    .getByRole('button', { name: /Mở khoá ·/ })
    .first()
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Mở khoá ·/ })
    .click();
  await expect(page.getByRole('img', { name: 'Trang 2', exact: true })).toBeVisible();
});

test('Quay lại từ chi tiết bộ truyện trở về tab danh mục sau khi đọc chương', async ({ page }) => {
  const browse = '/catalog?tab=browse';
  const detail = '/catalog/series/' + seriesId;
  const chapter = '/catalog/read/' + chapterId;
  await page.goto(browse);
  await page
    .getByRole('button', { name: new RegExp(title) })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(detail + '(\\?lang=\\w+)?$'));
  await page.getByRole('link', { name: /Đọc tiếp · Chương 1/i }).click();
  await expect(page).toHaveURL(new RegExp(chapter + '\\?'));
  await page.getByRole('link', { name: 'Về trang bộ truyện' }).click();
  await expect(page).toHaveURL(new RegExp(detail + '(\\?lang=\\w+)?$'));
  await page.getByRole('link', { name: 'Quay lại', exact: true }).click();
  await expect(page).toHaveURL(/\/catalog\?tab=browse$/);

  await page.goto(chapter + '?lang=vi');
  await page.getByRole('link', { name: 'Về trang bộ truyện' }).click();
  await expect(page).toHaveURL(new RegExp(detail + '(\\?lang=\\w+)?$'));
  await page.getByRole('link', { name: 'Quay lại', exact: true }).click();
  await expect(page).toHaveURL(/\/catalog$/);
});

test('Thanh bộ lọc vẫn thấy rõ bên dưới header khi cuộn', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 740 });
  await page.goto('/catalog?tab=browse');
  const filters = page.getByRole('navigation', { name: /thể loại/i });
  const cards = page.getByRole('main').getByRole('article');
  await expect(cards).toHaveCount(7);
  const header = page.getByRole('banner');
  const expectPinnedBelowHeader = () =>
    expect
      .poll(async () => {
        const head = (await header.boundingBox())!;
        return Math.round((await filters.boundingBox())!.y - head.y - head.height);
      })
      .toBe(22);
  const allGenres = filters.getByRole('button', { name: 'Tất cả' });
  await expect(filters).toHaveCSS('background-color', 'rgb(18, 17, 19)');
  await expect(allGenres).toHaveAttribute('aria-pressed', 'true');
  const firstGenre = filters.getByRole('button', { name: 'Drama / Strategy' });
  expect((await allGenres.boundingBox())!.x).toBeLessThan((await firstGenre.boundingBox())!.x);

  const firstCard = cards.first();
  const lastCard = cards.last();
  const filterBox = (await filters.boundingBox())!;
  const firstBox = (await firstCard.boundingBox())!;
  const lastBox = (await lastCard.boundingBox())!;
  expect(filterBox.y + filterBox.height).toBeLessThan(firstBox.y);
  expect(lastBox.y).toBeGreaterThan(firstBox.y);
  await page.evaluate(() => window.scrollTo(0, 250));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expectPinnedBelowHeader();
  await page.screenshot({
    path: testInfo.outputPath('catalog-desktop.png'),
    animations: 'disabled',
  });

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  // Điện thoại xếp thẻ thành hai cột vừa khung 390 px
  await expect.poll(async () => (await firstCard.boundingBox())!.width).toBeLessThan(195);
  const beforeScroll = (await filters.boundingBox())!.y;
  const search = (await page.getByRole('searchbox').boundingBox())!;
  expect(beforeScroll).toBeGreaterThanOrEqual(search.y + search.height);
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  await expectPinnedBelowHeader();
  await page.screenshot({
    path: testInfo.outputPath('catalog-mobile.png'),
    animations: 'disabled',
  });
  const fantasy = filters.getByRole('button', { name: 'Fantasy' });
  await fantasy.click();
  await expect(fantasy).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('main').getByRole('heading', { name: 'Fantasy' })).toBeVisible();
});
