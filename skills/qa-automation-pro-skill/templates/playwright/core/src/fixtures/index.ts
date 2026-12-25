// @if worker
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
// @endif
import { test as base, expect } from '@playwright/test';
// @if api
import type { APIRequestContext } from '@playwright/test';
// @endif
// @if api || db || worker
import { env } from '@config/env';
// @endif
// @if ui && auth && worker
import { DEFAULT_ROLE, type Role } from '@config/roles';
// @elif ui && auth
import { DEFAULT_ROLE, storageStateFor, type Role } from '@config/roles';
// @endif
// @if worker
import { logIn } from '@auth/login';
// @endif
// @if ui
import { HomePage } from '@pages/HomePage';
// @endif
// @if ui && auth
import { LoginPage } from '@pages/LoginPage';
// @endif
// @if api
import { UsersApi } from '@api/UsersApi';
import { buildUser, type NewUser } from '@data/builders/user.builder';
import type { User } from '@schemas/user.schema';
// @endif
// @if api && auth
import { fetchAuthToken } from '@api/auth';
// @endif
// @if db
import { createDbClient, type DbClient } from '@db/DbClient';
// @endif

/** Per-test fixtures: created fresh for every test, so tests never share state. */
type TestFixtures = {
  // @if ui
  /**
   * Fail the test on uncaught exceptions in the page (default: true). Turn off with
   * `test.use({ failOnPageErrors: false })` for tests that assert on the error themselves.
   */
  failOnPageErrors: boolean;
  /** Page errors to ignore, e.g. from third-party widgets you don't own: `test.use({ ignoredPageErrors: [/hotjar/i] })`. */
  ignoredPageErrors: RegExp[];
  // @if auth
  /** Account the test runs as (signed in already). Switch per file or describe: `test.use({ role: '<name>' })`. */
  role: Role;
  // @endif
  homePage: HomePage;
  // @endif
  // @if ui && auth
  loginPage: LoginPage;
  // @endif
  // @if api
  usersApi: UsersApi;
  /** A user created through the API before the test and deleted after it. */
  newUser: { payload: NewUser; user: User };
  // @endif
};

// @if api || db || worker
/** Per-worker fixtures: created once per worker process and reused by its tests. */
type WorkerFixtures = {
  // @if worker
  /** Logs in once per worker and role (lazily), returning the saved session file. */
  sessions: (role: Role) => Promise<string>;
  // @endif
  // @if api
  /** Request context for API_URL. Authenticated once per worker, not once per test. */
  apiRequest: APIRequestContext;
  // @endif
  // @if db
  /** Read-only database access, to verify what the application persisted. */
  db: DbClient;
  // @endif
};
// @else
type WorkerFixtures = Record<never, never>;
// @endif

export const test = base.extend<TestFixtures, WorkerFixtures>({
  // @if ui
  failOnPageErrors: [true, { option: true }],
  ignoredPageErrors: [[], { option: true }],
  // Wraps the built-in page (instead of an auto fixture) so API-only tests never start a browser.
  page: async ({ page, failOnPageErrors, ignoredPageErrors }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => {
      const text = `${error.name}: ${error.message}`;
      if (!ignoredPageErrors.some((pattern) => pattern.test(text))) errors.push(text);
    });
    await use(page);
    if (failOnPageErrors) expect(errors, 'uncaught exceptions in the page').toEqual([]);
  },
  // @if auth
  role: [DEFAULT_ROLE, { option: true }],
  // @if worker
  // Session per worker: no setup project. Use it when tests change account state, or sessions are short.
  sessions: [
    async ({ browser, playwright }, use, workerInfo) => {
      // A context made by hand does not get the config's `use` options: set what login needs explicitly.
      playwright.selectors.setTestIdAttribute(env.TEST_ID_ATTRIBUTE);
      const files = new Map<Role, string>();
      await use(async (role) => {
        const saved = files.get(role);
        if (saved) return saved;
        const file = join(workerInfo.project.outputDir, '.auth', `${role}-${workerInfo.parallelIndex}.json`);
        const context = await browser.newContext({ baseURL: env.BASE_URL });
        await logIn(await context.newPage(), role);
        mkdirSync(dirname(file), { recursive: true });
        await context.storageState({ path: file });
        await context.close();
        files.set(role, file);
        return file;
      });
    },
    { scope: 'worker' },
  ],
  storageState: async ({ role, sessions }, use) => {
    await use(await sessions(role));
  },
  // @else
  // Sessions saved by the setup project, one file per role.
  storageState: async ({ role }, use) => {
    await use(storageStateFor(role));
  },
  // @endif
  // @endif
  homePage: async ({ page }, use) => {
    await use(new HomePage(page));
  },
  // @endif
  // @if ui && auth
  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));
  },
  // @endif
  // @if api
  apiRequest: [
    async ({ playwright }, use) => {
      // @if auth
      const token = await fetchAuthToken(playwright.request, env.API_URL, {
        username: env.TEST_USERNAME,
        password: env.TEST_PASSWORD,
      });
      // @endif
      const context = await playwright.request.newContext({
        baseURL: env.API_URL,
        extraHTTPHeaders: {
          Accept: 'application/json',
          // @if auth
          Authorization: `Bearer ${token}`,
          // @endif
        },
      });
      await use(context);
      await context.dispose();
    },
    { scope: 'worker' },
  ],
  usersApi: async ({ apiRequest }, use) => {
    const usersApi = new UsersApi(apiRequest);
    await use(usersApi);
    // Teardown runs even when the test fails, so test data never leaks.
    await usersApi.deleteCreated();
  },
  newUser: async ({ usersApi }, use) => {
    const payload = buildUser();
    const user = await usersApi.create(payload);
    await use({ payload, user });
  },
  // @endif
  // @if db
  db: [
    async ({}, use) => {
      if (!env.DATABASE_URL) {
        throw new Error('DATABASE_URL is not set. Tests that use the `db` fixture need it (see .env.example).');
      }
      const db = await createDbClient(env.DATABASE_URL);
      await use(db);
      await db.close();
    },
    { scope: 'worker' },
  ],
  // @endif
});

export { expect };
