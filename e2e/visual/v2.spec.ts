import { expect, test } from '@playwright/test';
import { MOCK_PUBLIC_SERIES, MOCK_SERIES_DETAIL } from '../fixtures/mockData';

test.beforeEach(async ({ page, colorScheme }) => {
  await page.clock.setFixedTime(new Date('2026-10-20T12:00:00Z'));
  await page.addInitScript(
    (theme) => {
      localStorage.setItem('pf.color-mode', theme);
      localStorage.setItem('pf.ui-kit', 'v2');
      localStorage.setItem('panelforge_lang', 'en');
    },
    colorScheme === 'dark' ? 'dark' : 'light',
  );

  // Vite also serves application modules from /src/api/.
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/catalog/series') return route.fulfill({ json: MOCK_PUBLIC_SERIES });
      if (path === `/api/catalog/series/${MOCK_SERIES_DETAIL.id}`) {
        return route.fulfill({ json: MOCK_SERIES_DETAIL });
      }
      return route.abort();
    },
  );
});

test('primitive gallery', async ({ page, colorScheme }) => {
  await page.goto('/dev/ui-gallery?kit=v2');
  await expect(page.getByRole('heading', { name: 'UI primitive gallery' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme ?? 'light');
  await expect(page.locator('html')).not.toHaveAttribute('data-kit', /.+/);
  await expect(page).toHaveScreenshot('ui-gallery.png', {
    fullPage: true,
    // The retry countdown uses real timers even with a fixed calendar time.
    mask: [page.getByTestId('dashboard-error-status')],
  });
});

for (const { name, title } of [
  { name: 'modal', title: 'Preview chapter' },
  { name: 'drawer', title: 'Chapter details' },
  { name: 'confirm', title: 'Remove chapter?' },
]) {
  test(`gallery ${name}`, async ({ page }) => {
    await page.goto(`/dev/ui-gallery?kit=v2&open=${name}`);
    const dialog = page.getByRole('dialog', { name: title });
    await expect(dialog).toBeVisible();
    // Only the dialog: the dimmed page behind the backdrop rendered unevenly between runs.
    await expect(dialog).toHaveScreenshot(`ui-gallery-${name}.png`);
  });
}

for (const { path, name } of [
  { path: '/', name: 'home' },
  { path: '/login', name: 'login' },
  { path: '/catalog', name: 'catalog' },
]) {
  test(name, async ({ page }) => {
    await page.goto(path);
    if (name === 'login') {
      await expect(page.locator('#auth-dialog-title')).toBeVisible();
    } else {
      await expect(
        page.getByRole('heading', { name: 'Lantern of the Tide', level: 3 }),
      ).toBeVisible();
      await expect(
        page.locator('.pf-update-copy').getByText('Ch. 2', { exact: true }),
      ).toBeVisible();
    }
    await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
  });
}
