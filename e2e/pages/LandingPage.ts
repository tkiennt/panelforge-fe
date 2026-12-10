import { Page, Locator } from '@playwright/test';

export class LandingPage {
  readonly page: Page;
  readonly logo: Locator;
  readonly loginButton: Locator;
  readonly registerButton: Locator;
  readonly heroSection: Locator;
  readonly navFeaturesLink: Locator;
  readonly navWorkflowLink: Locator;
  readonly navShowcaseLink: Locator;

  constructor(page: Page) {
    this.page = page;
    this.logo = page.locator('header span:has-text("PanelForge")').first();
    this.loginButton = page
      .locator('header')
      .getByRole('button', { name: /Đăng nhập|Sign in/i })
      .first();
    this.registerButton = page.getByTestId('nav-open-studio').first();
    this.heroSection = page.locator('section[aria-labelledby="landing-hero-title"]').first();
    this.navFeaturesLink = page.locator('header a[href="#landing-explore"]').first();
    this.navWorkflowLink = page
      .locator('header button[popovertarget="landing-genre-menu"]')
      .first();
    this.navShowcaseLink = page.locator('header a[href="#landing-studio"]').first();
  }

  async goto() {
    await this.page.goto('/', { waitUntil: 'domcontentloaded' });
  }

  async openLoginModal() {
    await this.loginButton.click();
    await this.page.getByTestId('auth-gate-modal').waitFor({ state: 'visible' });
  }

  async openRegisterModal() {
    await this.registerButton.click();
    await this.page.waitForSelector('[role="dialog"], form', { state: 'visible' });
  }
}
