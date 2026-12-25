import type { Page } from '@playwright/test';
import { ROLES, type Role } from '@config/roles';
import { HomePage } from '@pages/HomePage';
import { LoginPage } from '@pages/LoginPage';
// @if mfa
import { freshTotp } from './totp';
// @endif

/**
 * Logs in as a role through the real login form and waits until the signed-in state is visible.
 * Used by the setup project (once per run) or the per-worker session fixture, never by tests directly.
 */
export async function logIn(page: Page, role: Role): Promise<void> {
  const account = ROLES[role];
  const loginPage = new LoginPage(page);
  await loginPage.goto();
  await loginPage.login(account.username, account.password);
  try {
    // @if mfa
    // Only roles with a TOTP secret get the code step. Generated once the field is there, so it is still valid.
    if ('totpSecret' in account) {
      await loginPage.oneTimeCodeInput.waitFor({ timeout: 15_000 });
      await loginPage.submitOneTimeCode(await freshTotp(account.totpSecret));
    }
    // @endif
    await new HomePage(page).header.userMenu.waitFor();
  } catch (error) {
    throw new Error(
      `Login as "${role}" did not reach the signed-in state. Check the credentials in .env` +
        // @if mfa
        ', the TOTP secret and the device clock' +
        // @endif
        ', and the LoginPage locators.',
      { cause: error },
    );
  }
}
