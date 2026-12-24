# Migrating Selenium / Cypress / WebdriverIO suites to Playwright

Migration is a rewrite against the real app, guided by the old tests; not a line-by-line translation.

## Workflow

1. **Inventory.** Write `scripts/legacy-inventory.mjs` to a temporary file and run
   `node <tmp>/legacy-inventory.mjs <legacy-suite-dir> --out MIGRATION_INVENTORY.md` (read-only, no network).
   It reports frameworks, test counts, hard waits, XPath, custom commands, stubs, skipped tests, hotspots and a
   migration order (lowest risk per test first). Read its numbers back to the user and agree on scope.
2. **Baseline.** If the old suite runs, record its results (pass / fail / flaky per test). Migrating a failing
   test produces a failing test: decide first.
3. **Scaffold** the new project (scaffolding.md) next to the old one, same repo is fine (`e2e-playwright/`).
4. **Pilot** the first area completely: it creates the fixtures, page objects and login everything else uses.
5. **Per test:** read the old test for intent, open the page, write the Playwright test with real locators,
   keep the same name and requirement tags, run it, check it fails when the feature is broken.
6. **Parity**: run old and new side by side (at least 5 runs), then retire the old tests per area.
7. Keep `MIGRATION_REPORT.md` up to date (template below).

## Mapping

| Legacy | Playwright |
|---|---|
| `cy.visit(url)`, `driver.get(url)`, `browser.url(url)` | `await page.goto(url)` (relative to `baseURL`) |
| `cy.get('#id')`, `By.id`, `By.cssSelector`, `$('sel')` | `getByRole` / `getByLabel` / `getByTestId` (re-observe the page) |
| `By.xpath('//button[text()="Pay"]')` | `page.getByRole('button', { name: 'Pay' })` |
| `cy.contains('Text')` | `page.getByText('Text')` or a role with name |
| `.should('be.visible')`, `assertTrue(el.isDisplayed())` | `await expect(locator).toBeVisible()` |
| `.should('have.text', x)`, `assertEquals(el.getText(), x)` | `await expect(locator).toHaveText(x)` (retrying) |
| `cy.wait(2000)`, `Thread.sleep`, `time.sleep`, `browser.pause` | delete; assert the state you were waiting for |
| `WebDriverWait(...).until(visibilityOf...)` | delete; web-first assertion or auto-waiting action |
| `cy.intercept(...).as('x'); cy.wait('@x')` | `const r = page.waitForResponse(...)` before the action, `await r` after |
| `cy.intercept` with a stubbed body | `await page.route(url, (route) => route.fulfill({ json }))` |
| `Cypress.Commands.add('login')`, `cy.session` | setup project per role or the `sessions` fixture (auth-advanced.md) |
| custom commands / keywords | fixtures (setup + teardown) or page-object methods |
| `driver.switchTo().frame('x')` | `page.frameLocator('#x').getByRole(...)` |
| new window / tab handles | `const popup = page.waitForEvent('popup'); await click; await popup` |
| `cy.origin(...)` | not needed: Playwright crosses origins natively |
| `@DataProvider`, `parametrize`, `it.each` | `for (const c of cases) test(\`... ${c.name}\`, ...)` |
| `beforeEach(login)` through the UI | storageState: start signed in |
| Page Factory `@FindBy` | page object with `readonly` locators in the constructor |
| `cy.fixture('user.json')` | builders in `src/data/builders` (unique data), JSON imports for static data |
| retries in the runner (`retryAnalyzer`, `--reruns`) | 0 locally, at most 1-2 in CI with traces; fix the flakes |
| Cucumber `.feature` files | keep the scenarios as test names / steps; plain Playwright tests unless BDD is required (then playwright-bdd) |

## What not to migrate

Skipped and disabled tests (decide with the user), duplicates, tests of third-party pages, tests that only
check that a page loads (merge into a meaningful one), sleeps and their comments.

## MIGRATION_REPORT.md template

```markdown
# Migration report: <suite> -> Playwright
| Area | Legacy tests | Migrated | Dropped (reason) | Remaining | Parity runs | Status |
|---|---|---|---|---|---|---|
| auth | 12 | 10 | 2 (duplicates) | 0 | 5/5 same verdicts | retired |

## Behaviour differences found
- <test>: old test passed because of <sleep / weak assertion>; new test fails -> bug <ticket>.

## Removed waits / XPath
- Hard waits removed: N. XPath replaced: N.
```
Report migration speed honestly: re-observing locators takes time; a migrated test that was never seen failing
does not count as done.
