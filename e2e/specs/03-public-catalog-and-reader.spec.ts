import { test, expect } from '@playwright/test';
import { CatalogPage } from '../pages/CatalogPage';
import { MOCK_PUBLIC_SERIES, MOCK_SERIES_DETAIL, MOCK_CHAPTER_READ } from '../fixtures/mockData';

test.describe('E2E: Public Catalog & Manga Reader (CF5, BR-14, BR-24)', () => {
  let catalogPage: CatalogPage;

  test.beforeEach(async ({ page }) => {
    const cors = (route: any) => ({
      'access-control-allow-origin': route.request().headers().origin ?? 'http://localhost:3000',
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers':
        route.request().headers()['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
    });

    // Intercept catalog API requests to ensure reliable, isolated E2E tests
    await page.route(/\/api\/catalog\/series(\?.*)?$/i, async (route) => {
      if (route.request().method() === 'OPTIONS') {
        return route.fulfill({ status: 204, headers: cors(route) });
      }
      const url = new URL(route.request().url());
      const genre = url.searchParams.get('genre');
      const items = genre
        ? MOCK_PUBLIC_SERIES.items.filter((s) => s.genre === genre)
        : MOCK_PUBLIC_SERIES.items;
      await route.fulfill({
        status: 200,
        headers: cors(route),
        contentType: 'application/json',
        body: JSON.stringify({ ...MOCK_PUBLIC_SERIES, items, totalCount: items.length }),
      });
    });

    await page.route(
      /\/api\/catalog\/series\/d2b3993d-8b27-4b0a-ab8c-d3683d54a5b9(\?.*)?$/i,
      async (route) => {
        if (route.request().method() === 'OPTIONS') {
          return route.fulfill({ status: 204, headers: cors(route) });
        }
        await route.fulfill({
          status: 200,
          headers: cors(route),
          contentType: 'application/json',
          body: JSON.stringify(MOCK_SERIES_DETAIL),
        });
      },
    );

    await page.route(/\/api\/catalog\/chapters\//i, async (route) => {
      if (route.request().method() === 'OPTIONS') {
        return route.fulfill({ status: 204, headers: cors(route) });
      }
      await route.fulfill({
        status: 200,
        headers: cors(route),
        contentType: 'application/json',
        body: JSON.stringify(MOCK_CHAPTER_READ),
      });
    });

    catalogPage = new CatalogPage(page);
    await catalogPage.goto();
  });

  test('TC-CATALOG-01: Hiển thị danh mục tác phẩm đã phát hành từ API công khai', async ({
    page,
  }) => {
    // 1. Kiểm tra điều hướng danh mục công khai
    await expect(catalogPage.title).toBeVisible();

    // 2. Kiểm tra bộ truyện mẫu xuất hiện trên giao diện
    await expect(page.locator('text=Lantern of the Tide').first()).toBeVisible();
    await expect(page.locator('text=Neon Ronin').first()).toBeVisible();

    // 3. Kiểm tra thông tin Studio xuất bản
    await expect(page.locator('text=Studio Moonlight').first()).toBeVisible();
  });

  test('TC-CATALOG-02: Lọc danh mục theo thể loại', async ({ page }) => {
    // Chọn thể loại "Fantasy / Isekai" trên dải thể loại
    const fantasyChip = page
      .locator('nav.pf-genre-ribbon button.pf-genre-btn', {
        hasText: 'Fantasy / Isekai',
      })
      .first();
    await expect(fantasyChip).toBeVisible();
    await fantasyChip.click();

    // Đảm bảo chuyển sang tab lọc và nút thể loại được đánh dấu đang chọn (aria-pressed="true")
    const activeChip = page
      .locator('nav.pf-genre-ribbon button.pf-genre-btn', { hasText: 'Fantasy / Isekai' })
      .first();
    await expect(activeChip).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { level: 2, name: 'Fantasy / Isekai' })).toBeVisible();
    await expect(page.getByText('1 bộ truyện')).toBeVisible();
    await expect(page.locator('text=Lantern of the Tide').first()).toBeVisible();
  });

  test('TC-CATALOG-03: Xem chi tiết bộ truyện và danh sách chương', async ({ page }) => {
    // Mở chi tiết truyện "Lantern of the Tide" từ thẻ truyện ở tab Tất cả truyện
    await page.getByRole('tab', { name: 'Tất cả truyện' }).click();
    await page
      .getByRole('article')
      .getByRole('button', { name: /^Lantern of the Tide/ })
      .click();

    // Kiểm tra trang chi tiết truyện và danh sách chương mở ra
    await expect(page).toHaveURL(/\/catalog\/series\/d2b3993d-8b27-4b0a-ab8c-d3683d54a5b9/);
    await expect(page.locator('text=The Letter in the Foam').first()).toBeVisible();
    await expect(page.locator('text=Whispers from the Abyssal Core').first()).toBeVisible();
  });
});
