import type { Locator, Page } from '@playwright/test';
import { BasePage } from './BasePage';
import { HeaderComponent } from './components/HeaderComponent';

// TODO(adapt): path and landmarks of the real landing page.
export class HomePage extends BasePage {
  protected readonly path = '/';

  readonly header: HeaderComponent;
  readonly mainHeading: Locator;

  constructor(page: Page) {
    super(page);
    this.header = new HeaderComponent(page);
    this.mainHeading = page.getByRole('heading', { level: 1 });
  }

  protected override async waitForReady(): Promise<void> {
    await this.mainHeading.waitFor();
  }
}
