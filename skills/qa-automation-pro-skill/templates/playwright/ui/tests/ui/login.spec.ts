// @if auth
import { test, expect } from '@fixtures';
import { env } from '@config/env';
import { buildUser } from '@data/builders/user.builder';
// @if mfa
// @if mfadefault
import { freshTotp, totp } from '@auth/totp';
// @else
import { totp } from '@auth/totp';
// @endif
// @endif

// Deliberately invalid credentials (constants keep the intent explicit).
const WRONG_PASSWORD = 'Wrong-password-1';
const ANY_PASSWORD = 'Any-password-1';

// Login tests must start logged out.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe('Login', () => {
  test.beforeEach(async ({ loginPage }) => {
    await loginPage.goto();
  });

  test('logs in with valid credentials', { tag: '@smoke' }, async ({ page, loginPage, homePage }) => {
    await loginPage.login(env.TEST_USERNAME, env.TEST_PASSWORD);
    // @if mfadefault
    await loginPage.submitOneTimeCode(await freshTotp(env.TEST_TOTP_SECRET));
    // @endif

    await expect(homePage.header.userMenu).toBeVisible();
    await expect(page).not.toHaveURL(/login/);
  });

  // TODO(adapt): the exact error messages of the real app.
  const invalidLogins = [
    { name: 'a wrong password', username: () => env.TEST_USERNAME, password: WRONG_PASSWORD, error: /invalid|incorrect/i },
    { name: 'an unknown user', username: () => buildUser().email, password: ANY_PASSWORD, error: /invalid|incorrect/i },
    { name: 'an empty username', username: () => '', password: ANY_PASSWORD, error: /required/i },
    { name: 'an empty password', username: () => env.TEST_USERNAME, password: '', error: /required/i },
  ];

  for (const { name, username, password, error } of invalidLogins) {
    test(`shows an error and stays on the login page for ${name}`, async ({ page, loginPage }) => {
      await loginPage.login(username(), password);

      await expect(loginPage.errorMessage).toContainText(error);
      await expect(page).toHaveURL(/login/);
    });
  }
  // @if mfa

  test('rejects a wrong one-time code', async ({ loginPage, homePage }) => {
    await loginPage.login(env.{{MFA_PREFIX}}USERNAME, env.{{MFA_PREFIX}}PASSWORD);
    // A code from an hour ago: right format, never valid now.
    await loginPage.submitOneTimeCode(totp(env.{{MFA_PREFIX}}TOTP_SECRET, { timestamp: Date.now() - 3_600_000 }));

    // TODO(adapt): the exact message the app shows for a wrong code.
    await expect(loginPage.errorMessage).toContainText(/invalid|incorrect|wrong/i);
    await expect(homePage.header.userMenu).toBeHidden();
  });
  // @endif
});
// @endif
