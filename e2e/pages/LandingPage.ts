import { Page, Locator } from '@playwright/test';

export class LandingPage {
  readonly page: Page;
  readonly logo: Locator;
  readonly loginLink: Locator;
  readonly openStudioLink: Locator;
  readonly heroTitle: Locator;
  readonly exploreLink: Locator;

  constructor(page: Page) {
    this.page = page;
    this.logo = page.locator('header').getByRole('link', { name: 'PanelForge' });
    this.loginLink = page.locator('header').getByRole('link', { name: 'Đăng nhập' });
    this.openStudioLink = page.locator('header').getByRole('link', { name: 'Mở Studio' });
    this.heroTitle = page.getByRole('main').getByRole('heading', { level: 1 });
    this.exploreLink = page.getByRole('main').getByRole('link', { name: 'Khám phá truyện' });
  }

  async goto() {
    await this.page.goto('/', { waitUntil: 'domcontentloaded' });
  }
}
