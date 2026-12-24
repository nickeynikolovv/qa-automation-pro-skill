import { test, expect } from '@fixtures';

/*
 * Hybrid tests: set up state through the API (fast, reliable), verify it through the UI
 * (what the user sees). Only the behaviour under test goes through the browser.
 */
// @if auth
test.use({ storageState: { cookies: [], origins: [] } });

test.describe('New user journey', () => {
  test(
    'a user created through the API can log in and sees their name',
    { tag: '@regression' },
    async ({ newUser, loginPage, homePage }) => {
      await test.step('log in through the UI', async () => {
        await loginPage.goto();
        await loginPage.login(newUser.payload.email, newUser.payload.password);
      });

      await test.step('see their own name in the header', async () => {
        // TODO(adapt): where the app shows the logged-in user.
        await expect(homePage.header.userMenu).toContainText(newUser.payload.firstName);
      });
    },
  );
});
// @else
test.describe('API to UI consistency', () => {
  test('a user created through the API is shown in the UI', { tag: '@regression' }, async ({ page, newUser, homePage }) => {
    // TODO(adapt): open the page that lists users.
    await homePage.goto();

    await expect(page.getByRole('row', { name: newUser.payload.email })).toBeVisible();
  });
});
// @endif
