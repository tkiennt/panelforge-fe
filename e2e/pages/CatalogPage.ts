import { Page, Locator } from '@playwright/test';

export class CatalogPage {
  readonly page: Page;
  readonly title: Locator;
  readonly searchInput: Locator;
  readonly searchSubmitButton: Locator;
  readonly genreSelect: Locator;
  readonly seriesCards: Locator;
  readonly refreshButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.title = page.getByRole('banner').getByRole('link', { name: 'Tất cả truyện' }).first();
    this.searchInput = page.getByRole('banner').getByRole('searchbox');
    this.searchSubmitButton = page.locator('button[type="submit"]:has-text("Tìm")').first();
    this.genreSelect = page.getByRole('combobox', { name: /thể loại/i });
    this.seriesCards = page.locator('button:has(h3), button.pf-banner-art-btn');
    this.refreshButton = page.locator('button[title="Làm mới danh mục"]').first();
  }

  async goto() {
    await this.page.goto('/catalog', { waitUntil: 'domcontentloaded' });
  }

  async search(keyword: string) {
    await this.searchInput.fill(keyword);
    await this.searchSubmitButton.click();
  }

  async selectGenre(genreName: string) {
    await this.genreSelect.selectOption(genreName);
  }
}
