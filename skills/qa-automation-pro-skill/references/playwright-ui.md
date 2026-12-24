# Playwright UI best practices

## 1. Locators: what the user sees, in this order

1. `page.getByRole('button', { name: 'Save' })`: role + accessible name. Also tests accessibility.
2. `getByLabel('Email')`, `getByPlaceholder(...)`, `getByText(...)`, `getByAltText(...)`.
3. `getByTestId('cart-badge')`: stable contract with devs (attribute set via `testIdAttribute` in config).
4. CSS only as a last resort, short and semantic (`form#checkout`), with a comment why. Never XPath,
   generated classes (`.css-1x2y3z`), or position chains (`div > div:nth-child(3)`).

Make locators unique without positions:
```ts
const row = page.getByRole('row').filter({ hasText: order.id });          // scope by content
await row.getByRole('button', { name: 'Cancel' }).click();                  // then chain inside
page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Pro plan' }) });
page.getByRole('button', { name: 'Submit', exact: true });                  // exact match when names overlap
page.getByRole('button', { name: 'Accept' }).or(page.getByRole('button', { name: 'Agree' })); // A/B variants
```
Use `.first()` / `.nth()` only when order IS the behaviour (e.g. "newest item is on top").

Verify locators against the real app before using them: Playwright MCP browser snapshot, `npx playwright codegen <url>`,
or the locator picker in UI mode (`npx playwright test --ui`). Never invent a locator.

## 2. Waiting: let Playwright do it

- Actions (`click`, `fill`, `check`) auto-wait for visible, stable, enabled, receiving events.
- Web-first assertions retry until timeout: `await expect(locator).toBeVisible()`, `toHaveText`, `toHaveValue`,
  `toHaveCount`, `toHaveURL`, `toHaveAttribute`, `toBeEnabled`, `toContainText`.
- Wait for a specific response when the UI gives no signal:
  ```ts
  const saved = page.waitForResponse((r) => r.url().includes('/api/profile') && r.request().method() === 'PUT');
  await profile.save();
  expect((await saved).ok()).toBe(true);
  ```
- Polling something that is not a locator: `await expect.poll(() => api.getStatus(id)).toBe('paid')`.
- Retrying a block of steps (rare): `await expect(async () => { ... }).toPass({ timeout: 10_000 })`.

Never: `waitForTimeout`, `setTimeout` sleeps, `waitForLoadState('networkidle')`, `waitForSelector`,
`force: true` (hides overlays/disabled-button bugs), `expect(await locator.isVisible()).toBe(true)` (no retry).

## 3. Assertions that mean something

- Assert the business outcome: the order appears with the right total, not "a toast appeared".
- Prefer specific matchers: `toHaveText('3 items')` over `toBeVisible()` when the text matters.
- Add a message for non-obvious checks: `expect(total, 'cart total after discount').toBe(90)`.
- `expect.soft()` for several independent checks on one screen (the test continues, reports all).
- Negative checks need care: `await expect(dialog).toBeHidden()` (retries) rather than `toHaveCount(0)` right after an action.
- ARIA snapshots for structure: `await expect(page.getByRole('navigation')).toMatchAriaSnapshot(...)`.

### Known application bugs: characterisation tests

When the app is wrong, do not hide it and do not weaken the test. Pin down today's wrong behaviour
explicitly, tagged and linked to the issue, with a message that says what to change once it is fixed:
```ts
test.describe('Known bugs', { tag: '@known-bug' }, () => {
  test('choosing Z to A snaps back and does not reorder', { annotation: { type: 'issue', description: 'JIRA-123' } }, async ({ inventoryPage }) => {
    const before = await inventoryPage.productNames();
    await inventoryPage.sortBy('Name (Z to A)');
    await expect(inventoryPage.sortSelect, 'BUG: selection reverts (fixed? expect "za")').toHaveValue('az');
    await expect(inventoryPage.productNameLabels, 'BUG: order unchanged').toHaveText(before);
  });
});
```
Green while the bug exists; red when it is fixed (update the test to the correct behaviour) AND red when the
test itself breaks. Avoid `test.fail()` for this: it accepts ANY failure (a renamed locator, a timeout), so a
broken test looks like a tracked bug forever. In practice, the explicit version also documents the real
behaviour precisely (in the demo shop it revealed that the dropdown itself reverts, which `test.fail()` hid).
Never use `.skip` for bugs: skipped tests stop telling you anything.

### Read lists with retrying assertions

`allTextContents()` / `count()` read once. To compare a list after an action, assert on the locator:
`await expect(page.getByTestId('item-name')).toHaveText(['A', 'B', 'C'])`, or wrap a computed value in
`await expect.poll(() => readPrices()).toEqual(expected)`. Compute the expected value from data captured
before the action, so the assertion cannot be satisfied by the old state.

### The default-state trap

If the page already looks "right" before the action (list already in A-Z order, badge already hidden), the
assertion cannot detect a broken action. Move to a different state first, or assert that the state changed.

## 4. Page objects and components

```ts
export class CartPage extends BasePage {
  protected readonly path = '/cart';
  readonly items: Locator;
  readonly checkoutButton: Locator;

  constructor(page: Page) {
    super(page);
    this.items = page.getByRole('listitem');
    this.checkoutButton = page.getByRole('button', { name: 'Checkout' });
  }

  item(name: string): Locator {
    return this.items.filter({ hasText: name });
  }

  async remove(name: string): Promise<void> {
    await this.item(name).getByRole('button', { name: 'Remove' }).click();
  }
}
```
- Locators as readonly properties; actions as intent-level methods. No assertions inside.
- A method returns data or nothing; return another page object only for real navigation.
- Components (header, modal, data table) take a root locator, so the same class works anywhere.
- Do not wrap every Playwright call ("clickSaveButton"); wrap user intent ("saveProfile(data)").
- Register every page object as a fixture; tests receive them: `async ({ cartPage }) => ...`.

## 5. Fixtures

```ts
export const test = base.extend<{ cartPage: CartPage; product: Product }, { apiRequest: APIRequestContext }>({
  cartPage: async ({ page }, use) => { await use(new CartPage(page)); },
  product: async ({ productsApi }, use) => {
    const product = await productsApi.create(buildProduct());
    await use(product);
    await productsApi.delete(product.id);          // teardown runs even if the test fails
  },
});
```
- Test-scoped by default; `{ scope: 'worker' }` for expensive shared things (auth token, DB pool).
- `{ auto: true }` for things every test needs (e.g. failing on console errors, see below).
- Fixtures compose: a fixture can depend on other fixtures. Prefer them over `beforeEach`.

## 6. Authentication

- Setup project logs in once and saves `storageState`; browser projects depend on it (template does this).
- Faster: log in via API in setup, then `context.addCookies()` / set localStorage, then save the state.
- Several roles: one storage file per role (`.auth/admin.json`, `.auth/viewer.json`) and
  `test.use({ storageState: '.auth/admin.json' })` per file/describe.
- Tests of the login itself opt out: `test.use({ storageState: { cookies: [], origins: [] } })`.
- Session lifetime: `storageState` saves each cookie's absolute expiry time. The setup project logs in fresh at
  the start of every run, so this only bites when a run outlives the session (long suites, many repeats,
  short sessions: saucedemo's is 10 minutes). The symptom looks like flakiness: tests late in the run land on
  the login page. Check the session cookie's `expires` in setup and print a warning when it is short. Fixes:
  log in per worker (a worker-scoped fixture that saves one storage file per `workerIndex`), shard or shorten
  runs, or get a longer session in the test environment. Rewriting the cookie to a browser-session cookie
  (`expires: -1`) only helps when the app checks the session in the browser; a server ends its session anyway,
  so on most apps that just turns the symptom into 401s.
- `.auth/` is git-ignored: it contains live session tokens.

## 7. Network control

- Mock third parties and hard-to-reach states:
  ```ts
  await page.route('**/api/recommendations', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/checkout', (route) => route.fulfill({ status: 500, json: { message: 'Down' } }));
  ```
- Modify a real response: `const response = await route.fetch(); await route.fulfill({ response, json: {...} })`.
- Block noise (analytics, chat widgets) to speed up and stabilise: `page.route(/analytics|hotjar/, (r) => r.abort())`.
- Time-dependent UI: `await page.clock.install({ time: new Date('2025-01-01T10:00:00Z') })`.
- Do not mock the system under test in E2E tests; mocking is for isolating it from what you don't own.
- Seed client-side state instead of clicking through setup (when the app keeps it in storage), as a fixture:
  ```ts
  seedCart: async ({ context }, use) => {
    await use(async (...ids: number[]) => {
      await context.addInitScript((cart) => {
        if (!sessionStorage.getItem('seeded')) {                 // seed once, not on every navigation
          localStorage.setItem('cart-contents', JSON.stringify(cart));
          sessionStorage.setItem('seeded', 'true');
        }
      }, ids);
    });
  },
  ```
  Confirm the storage key and format in DevTools first; keep one test that goes through the real UI path.

## 8. Accessibility and visual checks

- `@axe-core/playwright` on key pages (template: `scanAccessibility(page)` + `formatViolations`). Exclude
  third-party widgets explicitly, never disable rules silently.
- Keyboard: tab through the critical form, `await expect(locator).toBeFocused()`.
- Visual: `await expect(page).toHaveScreenshot({ mask: [page.getByTestId('timestamp')], maxDiffPixelRatio: 0.01 })`.
  Only on stable pages; baselines are OS/browser specific, so generate them in CI's environment (Docker image).

## 9. Catching hidden errors

The template fails any test whose page throws an uncaught exception: it wraps the built-in `page` fixture
(not an `auto` fixture, which would open a browser for API tests too). This is what catches a page that
"looks fine" but crashed in the console (e.g. a broken click handler).
- A test that asserts on the error itself: `test.use({ failOnPageErrors: false })`, then
  `const error = await page.waitForEvent('pageerror')` and assert on it.
- Noise from third parties you don't own: `test.use({ ignoredPageErrors: [/hotjar|intercom/i] })`, set per
  file or globally in `playwright.config.ts` (`use: { ignoredPageErrors: [...] }`). Never ignore the app's own errors.

## 10. Debugging and flaky triage

- Local: `npx playwright test --ui` (time travel), `--debug` (inspector), `--headed`, `PWDEBUG=1`.
- Failures: open the trace (`npx playwright show-trace test-results/.../trace.zip`): DOM snapshot, network,
  console, each action. Diagnose from the trace before changing code.
- Reproduce flakiness: `npx playwright test <file> --repeat-each=20 --workers=4 --retries=0`.
- Root causes, in order of frequency: missing `await` (lint catches it), non-unique locator, asserting before
  the app finished (use web-first/poll), shared or colliding data, animation/overlay, real app race (a bug: report it).
- `retries` in CI are a safety net that reports flaky tests, never the fix.

## 11. Config essentials (template already does this)

`fullyParallel`, `forbidOnly` in CI, `retries` only in CI, `trace: 'on-first-retry'` (CI) / `'retain-on-failure'` (local),
`screenshot: 'only-on-failure'`, `video: 'retain-on-failure'`, `actionTimeout` / `navigationTimeout` set,
`testIdAttribute` matching the app, projects with `dependencies` for setup, `webServer` when the app runs locally.

## 12. Playwright test agents (optional)

`npx playwright init-agents --loop=claude` adds planner / generator / healer agent definitions. They work well
with this framework: the generator should be told to use the project's fixtures and page objects
(CLAUDE.md does that), and healer fixes must still pass `npm run verify` and review.
