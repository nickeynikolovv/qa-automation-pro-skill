// @if !worker
import { test as setup, expect } from '@fixtures';
import { logIn } from '@auth/login';
import { shortSessionWarnings } from '@auth/session';
import { ROLES, storageStateFor, type Role } from '@config/roles';
import { HomePage } from '@pages/HomePage';

// Setup starts logged out; it creates the sessions the browser projects then reuse.
setup.use({ storageState: { cookies: [], origins: [] } });

/**
 * Logs in once per role and saves each browser session. Browser projects depend on this project, so
 * every UI test starts signed in (as DEFAULT_ROLE, or the role picked with test.use({ role })).
 *
 * Faster alternative when the app allows it: log in through the API, put the returned cookie or
 * token into the context (context.addCookies / localStorage), then save the state.
 */
for (const role of Object.keys(ROLES) as Role[]) {
  setup(`log in as ${role} and save the session`, async ({ page, browser }) => {
    await logIn(page, role);

    const state = await page.context().storageState({ path: storageStateFor(role) });

    // Proves the saved session works: a new browser context that starts from the file must be signed in.
    const context = await browser.newContext({ storageState: storageStateFor(role) });
    const savedSession = new HomePage(await context.newPage());
    await savedSession.goto();
    await expect(savedSession.header.userMenu, `the saved session of "${role}" is signed in`).toBeVisible();
    await context.close();

    setup.info().annotations.push(...shortSessionWarnings(state.cookies));
  });
}
// @endif
