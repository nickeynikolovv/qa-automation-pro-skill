import type { Page } from '@playwright/test';

/**
 * Base for all page objects.
 *
 * Page objects expose locators and user-level actions ("login", "addToCart"), never raw clicks
 * on CSS. They contain NO assertions: tests assert, so each test shows what it verifies.
 */
export abstract class BasePage {
  /** Path relative to baseURL, starting with "/". */
  protected abstract readonly path: string;

  constructor(readonly page: Page) {}

  async goto(): Promise<void> {
    await this.page.goto(this.path);
    await this.waitForReady();
  }

  /**
   * Waits for the element that proves the page is usable.
   * Override it in each page. Never use timeouts or 'networkidle' here.
   */
  protected async waitForReady(): Promise<void> {
    // Default: nothing extra to wait for.
  }
}
