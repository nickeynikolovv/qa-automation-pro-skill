# CLAUDE.md: {{PROJECT_NAME}}

{{STACK_SUMMARY}}

These rules apply to every test and helper you write or change in this project.

## Layout
<!-- @if pw -->
- `src/fixtures/index.ts`: custom fixtures. Tests import `test` and `expect` from `@fixtures`, never from `@playwright/test`.
<!-- @endif -->
<!-- @if ui -->
- `src/pages/`: page objects (extend `BasePage`); `src/pages/components/`: reusable parts scoped to a root locator.
<!-- @endif -->
<!-- @if pw && api -->
- `src/api/`: API service objects (extend `BaseApi`), one per resource.
<!-- @endif -->
<!-- @if jest -->
- `src/clients/HttpClient.ts`: axios factory. `src/services/`: API service objects (extend `BaseService`), one per resource.
- `tests/support/`: custom matchers (`toHaveStatus`, `toMatchSchema`) and authenticated clients.
<!-- @endif -->
<!-- @if api -->
- `src/schemas/`: zod schemas = the API contract. Every response body is validated against one.
<!-- @endif -->
<!-- @if db -->
- `src/db/`: read-only database client; SQL lives in `src/db/queries/`, never in tests.
<!-- @endif -->
<!-- @if ui && auth -->
- `src/auth/` + `src/config/roles.ts`: login per role ({{ROLE_LIST}}). Tests start signed in as the default role; switch to another role from `ROLES` with `test.use({ role: '<name>' })`. Login tests opt out with `test.use({ storageState: { cookies: [], origins: [] } })`. Sessions are saved <!-- @if worker -->per worker (fixture `sessions`)<!-- @endif --><!-- @if !worker -->once per run by the setup project<!-- @endif -->; a setup warning about a short session means long runs will hit expired sessions.
<!-- @endif -->
<!-- @if api -->
- `src/schemas/generated/`: generated from the OpenAPI spec by `npm run gen:api` (never edit by hand). Hand-written schemas stay beside it.
<!-- @endif -->
<!-- @if visual -->
- `tests/visual/`: screenshot tests, run ONLY through `npm run test:visual` (pinned Docker image). Baselines live in `tests/__screenshots__/` and are reviewed like code.
<!-- @endif -->
<!-- @if a11y -->
- `tests/a11y/`: WCAG 2.1 A/AA scan of key pages; accepted violations (with ticket) in `known-violations.ts`.
<!-- @endif -->
- `docs/requirements.csv`: requirements; tag each test with the ids it covers (`@APP-12`) for `npm run trace`.
- `src/data/builders/`: builders for unique test data. `src/config/env.ts`: validated env config (never read `process.env` elsewhere).
<!-- @if pw -->
- `tests/<area>/*.spec.ts`: specs, grouped by feature.
<!-- @endif -->
<!-- @if jest -->
- `tests/<area>/*.test.ts`: specs, grouped by feature.
<!-- @endif -->

## Non-negotiable rules
<!-- @if ui -->
- **Locators**: `getByRole` with name > `getByLabel` / `getByPlaceholder` / `getByText` > `getByTestId` > CSS (last resort, with a comment why). Never XPath, generated classes, or `nth-child` chains. Only use locators you observed in the real app.
- **Waiting**: rely on auto-waiting and web-first assertions (`await expect(locator).toBeVisible()`). Never `waitForTimeout`, `waitForSelector`, `networkidle`, or `force: true`.
- **Page objects** hold locators and actions, no assertions. Tests hold the assertions.
<!-- @endif -->
<!-- @if api -->
- **API tests** assert the status code AND validate the body against its schema; check the meaningful fields, not just "200 OK". Use `*Raw()` methods for negative tests.
- Endpoint paths are relative (`'users'`, not `'/users'`) so the API base path is kept.
<!-- @endif -->
<!-- @if db -->
- **DB checks** are read-only, parameterised (`$1` / `?`), and polled (`expect.poll` / `pollUntil`) when writes are asynchronous.
<!-- @endif -->
- **Every test asserts a business outcome.** Ask: would this test fail if the feature were broken?
- **Independent tests**: no order dependency, no shared mutable state, unique data from builders, cleanup in fixture teardown / `afterAll`.
<!-- @if ui && api -->
- Prefer API setup over UI setup; only the behaviour under test goes through the UI.
<!-- @endif -->
- **Never weaken an assertion, add a wait, or add a retry to make a test pass.** Find the root cause; if the app is wrong, report a bug.
- TypeScript strict: no `any`, no `@ts-ignore`, explicit return types on public methods.
- Name tests by behaviour (`'rejects a user without an email'`). Tag critical paths `@smoke`.
- Search for and resolve every `TODO(adapt)` marker before calling the work done.

## Commands
Run every command from the project root<!-- @if pw --> (from elsewhere Playwright finds no config: every `goto` fails with "invalid URL"; or pass `-c <path>/playwright.config.ts`)<!-- @endif -->.
- `npm test`: all tests
<!-- @if pw -->
- `npx playwright test tests/<area>/<file>.spec.ts`: one file; `--grep @smoke`: smoke only; `--ui`: UI mode
<!-- @endif -->
<!-- @if jest -->
- `npx jest tests/<area>/<file>.test.ts`: one file; `-t @smoke`: smoke only
<!-- @endif -->
- `npm run check`: format check + lint + typecheck + anti-pattern audit
- `npm run triage`: group the failures of the last run by root cause and list flaky tests (reads `reports/`)
- `npm run trace`: requirements coverage matrix from the `@ID` tags (`reports/traceability.md`)
<!-- @if api -->
- `npm run gen:api -- docs/openapi.json`: regenerate schemas from the spec; `npm run api:coverage -- docs/openapi.json`: which operations are tested
<!-- @endif -->
<!-- @if visual -->
- `npm run test:visual` / `npm run test:visual:update`: compare / update screenshot baselines (Docker)
<!-- @endif -->
- `npm run verify`: check + tests + stability run (use before calling work done)
<!-- @if pw -->
- `npm run report`: open the last HTML report; traces open with `npx playwright show-trace <zip>`
<!-- @endif -->

## Workflow
1. Explore the real behaviour first: <!-- @if ui -->the UI with the Playwright MCP browser or `npm run codegen`<!-- @endif --><!-- @if ui && api -->, and <!-- @endif --><!-- @if api -->the API through its OpenAPI spec or real requests<!-- @endif -->.
2. Write a short risk-based plan (P1 critical paths, P2 negative/validation, P3 edge cases).
3. Implement one flow at a time; run it; read failures (trace/report) before changing code.
4. Run `npm run verify`. Done = green, stable, no `TODO(adapt)`, audit clean.
