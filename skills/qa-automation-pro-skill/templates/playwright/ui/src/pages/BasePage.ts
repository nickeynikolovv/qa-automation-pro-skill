// @if auth
import type { Locator, Page } from '@playwright/test';
// @else
import type { Page } from '@playwright/test';
// @endif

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
  // @if auth

  /**
   * Fills a password without leaving it in the reports: `fill()` writes the value into the step title, so it ends up
   * in the HTML report that CI uploads. The native setter and events make React, Vue and Angular notice the change.
   */
  protected async fillSecret(field: Locator, value: string): Promise<void> {
    await field.waitFor();
    await field.focus();
    await field.evaluate((element, text) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(element, text);
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    }, value);
  }
  // @endif
}
