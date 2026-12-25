// @if auth
import type { Locator, Page } from '@playwright/test';
import { BasePage } from './BasePage';

// TODO(adapt): path, labels and button name observed in the real login form.
export class LoginPage extends BasePage {
  protected readonly path = '/login';

  readonly usernameInput: Locator;
  readonly passwordInput: Locator;
  readonly submitButton: Locator;
  readonly errorMessage: Locator;
  // @if mfa
  readonly oneTimeCodeInput: Locator;
  readonly verifyButton: Locator;
  // @endif

  constructor(page: Page) {
    super(page);
    this.usernameInput = page.getByLabel(/email|username/i);
    this.passwordInput = page.getByLabel(/password/i);
    this.submitButton = page.getByRole('button', { name: /log ?in|sign ?in/i });
    this.errorMessage = page.getByRole('alert');
    // @if mfa
    // TODO(adapt): the second-factor step as the app shows it.
    this.oneTimeCodeInput = page.getByLabel(/code|one-time|verification|otp/i);
    this.verifyButton = page.getByRole('button', { name: /verify|continue|submit/i });
    // @endif
  }

  protected override async waitForReady(): Promise<void> {
    await this.submitButton.waitFor();
  }

  async login(username: string, password: string): Promise<void> {
    await this.usernameInput.fill(username);
    await this.fillSecret(this.passwordInput, password);
    await this.submitButton.click();
  }
  // @if mfa

  async submitOneTimeCode(code: string): Promise<void> {
    await this.oneTimeCodeInput.fill(code);
    await this.verifyButton.click();
  }
  // @endif
}
// @endif
