import { test, expect } from '@playwright/test';
import { LandingPage } from '../pages/LandingPage';

test.describe('E2E: Landing Page & Navigation', () => {
  let landingPage: LandingPage;

  test.beforeEach(async ({ page }) => {
    test.slow();
    landingPage = new LandingPage(page);
    await landingPage.goto();
  });

  test('TC-LANDING-01: Trang chủ hiển thị đầy đủ thương hiệu PanelForge và Hero section', async () => {
    // 1. Kiểm tra logo PanelForge
    await expect(landingPage.logo).toBeVisible();

    // 2. Kiểm tra các nút hành động chính ở Header
    await expect(landingPage.loginLink).toBeVisible();
    await expect(landingPage.openStudioLink).toBeVisible();

    // 3. Kiểm tra Hero Section và tiêu đề chính
    await expect(landingPage.heroTitle).toHaveText(/Đọc truyện tranh\.\s*Làm truyện tranh\./);
    await expect(landingPage.exploreLink).toHaveAttribute('href', '/catalog');
  });

  test('TC-LANDING-02: Bấm nút "Đăng nhập" mở trang đăng nhập', async ({ page }) => {
    await landingPage.loginLink.click();
    await expect(page).toHaveURL(/\/login$/);

    // Kiểm tra trường nhập email và mật khẩu có sẵn
    await expect(page.locator('input[type="email"], #login-email').first()).toBeVisible();
    await expect(page.locator('input[type="password"], #login-password').first()).toBeVisible();
  });

  test('TC-LANDING-03: Điều hướng trực tiếp đến Thư viện Catalog công khai không cần đăng nhập (BR-24)', async ({
    page,
  }) => {
    // Điều hướng trực tiếp đến /catalog
    await page.goto('/catalog', { waitUntil: 'domcontentloaded' });

    // Kiểm tra điều hướng tab công khai và thanh tìm kiếm trên /catalog
    const nav = page.getByRole('banner').getByRole('navigation');
    await expect(nav.getByRole('link', { name: 'Khám phá' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Tất cả truyện' })).toBeVisible();

    // Kiểm tra thanh tìm kiếm
    await expect(page.getByRole('banner').getByRole('searchbox')).toBeVisible();
  });
});
