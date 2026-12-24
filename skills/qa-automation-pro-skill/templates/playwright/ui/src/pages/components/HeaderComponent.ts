import type { Locator, Page } from '@playwright/test';
import { BaseComponent } from './BaseComponent';

// TODO(adapt): use the accessible names observed in the real app.
export class HeaderComponent extends BaseComponent {
  readonly navigation: Locator;
  // @if auth
  readonly userMenu: Locator;
  readonly logoutButton: Locator;
  // @endif

  constructor(page: Page) {
    super(page.getByRole('banner'));
    this.navigation = this.root.getByRole('navigation');
    // @if auth
    this.userMenu = this.root.getByRole('button', { name: /account|profile|user menu/i });
    this.logoutButton = page.getByRole('menuitem', { name: /log ?out|sign ?out/i });
    // @endif
  }
  // @if auth

  async logout(): Promise<void> {
    await this.userMenu.click();
    await this.logoutButton.click();
  }
  // @endif
}
