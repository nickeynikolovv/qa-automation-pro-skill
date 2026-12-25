# {{PROJECT_NAME}}

{{STACK_SUMMARY}}

## Setup

```bash
npm ci
<!-- @if ui && cross -->
npx playwright install --with-deps chromium firefox webkit
<!-- @elif ui -->
npx playwright install --with-deps chromium
<!-- @endif -->
cp .env.example .env   # then fill in the values
```

<!-- @if github && auth || github && db -->
## CI secrets (GitHub Actions)

Before the first push, open the repository on GitHub, go to Settings > Secrets and variables > Actions and add these
secrets: <!-- @if auth -->`TEST_USERNAME, TEST_PASSWORD{{EXTRA_AUTH_CI_NAMES}}`<!-- @endif --><!-- @if auth && db -->, <!-- @endif --><!-- @if db -->`DATABASE_URL`<!-- @endif -->.
Without them the tests fail in CI. Pull requests from forks don't receive secrets, so their tests fail too.

<!-- @endif -->
<!-- @if gitlab && auth || gitlab && db -->
## CI variables (GitLab)

Before the first push, open the project on GitLab, go to Settings > CI/CD > Variables and add these
variables: <!-- @if auth -->`TEST_USERNAME, TEST_PASSWORD{{EXTRA_AUTH_CI_NAMES}}`<!-- @endif --><!-- @if auth && db -->, <!-- @endif --><!-- @if db -->`DATABASE_URL`<!-- @endif -->.
Mask the secret ones. Without them the tests fail in CI.

<!-- @endif -->
## Running tests

| Command | What it does |
|---|---|
| `npm test` | All tests |
| `npm run test:smoke` | Only `@smoke` tests |
<!-- @if ui -->
| `npm run test:browser` | Browser tests only |
| `npm run test:watch` | Playwright UI mode (watch, time-travel debugging) |
| `npm run test:headed` | Browser tests with a visible browser |
| `npm run test:debug` | Step through a test with the Playwright Inspector |
<!-- @endif -->
<!-- @if pw && api -->
| `npm run test:api` | API tests only |
<!-- @endif -->
| `npm run test:stability` | Deeper flakiness check: 5 runs without retries (`verify` does 3) |
| `npm run check` | Prettier check, ESLint, TypeScript, anti-pattern audit |
| `npm run triage` | Failures of the last run grouped by root cause, plus flaky tests |
| `npm run trace` | Requirements coverage matrix (`docs/requirements.csv` + `@ID` test tags) |
<!-- @if api -->
| `npm run gen:api -- <spec>` | Generate zod schemas and the operation map from an OpenAPI spec |
| `npm run api:coverage -- <spec>` | Which API operations the tests exercise |
<!-- @endif -->
<!-- @if visual -->
| `npm run test:visual` | Visual regression in the pinned Docker image |
| `npm run test:visual:update` | Accept new screenshots as baselines (review them in the PR) |
<!-- @endif -->
<!-- @if a11y -->
| `npm run test:a11y` | Accessibility scan of the key pages (report attached to each test) |
<!-- @endif -->
| `npm run verify` | `check` + tests + stability: the definition of done |
<!-- @if pw -->
| `npm run report` | Open the last HTML report |
<!-- @endif -->
<!-- @if allure -->
| `npm run allure:report` | Build and open the Allure report |
<!-- @endif -->

## Project structure

```
<!-- @if pw -->
src/fixtures/       Custom fixtures (tests import test/expect from @fixtures)
<!-- @endif -->
<!-- @if ui -->
src/pages/          Page objects and components (locators + actions, no assertions)
<!-- @endif -->
<!-- @if pw && api -->
src/api/            API service objects, one per resource
<!-- @endif -->
<!-- @if jest -->
src/clients/        Axios client factory
src/services/       API service objects, one per resource
<!-- @endif -->
<!-- @if api -->
src/schemas/        Zod schemas: the API contract, validated on every response
<!-- @endif -->
<!-- @if db -->
src/db/             Read-only database client and queries for verification
<!-- @endif -->
src/data/builders/  Unique test data builders
src/config/         Validated environment configuration
tests/              Specs, grouped by area
docs/               requirements.csv for the traceability matrix
scripts/            verify.sh (quality gate), audit.mjs (anti-pattern scan), triage.mjs (failure triage),
                    trace-matrix.mjs (requirements coverage)<!-- @if api -->, openapi-gen.mjs (contract generation)<!-- @endif --><!-- @if visual -->, visual.sh (Docker screenshots)<!-- @endif -->
```

## Design decisions

<!-- @if ui -->
- **User-facing locators** (`getByRole`, `getByLabel`) and **web-first assertions** only: resilient to markup changes, no sleeps.
<!-- @endif -->
<!-- @if ui && auth -->
- **Sessions per role** ({{ROLE_LIST}})<!-- @if !worker -->: a setup project logs in once per role and each test reuses the saved session<!-- @endif --><!-- @if worker -->: each worker logs in once per role, so tests that change account state never collide<!-- @endif -->. The setup warns when a session would expire mid-run.<!-- @if mfa --> MFA codes ({{MFA_ROLES}}) come from the TOTP secret, like an authenticator app.<!-- @endif -->
<!-- @endif -->
<!-- @if api -->
- **Contract validation**: every response body is parsed with a zod schema, so contract drift fails with a field-level message.
- **Raw vs typed service methods**: `createRaw()` for negative tests, `create()` for setup and happy paths.
<!-- @endif -->
<!-- @if pw && api -->
- **Worker-scoped authenticated API context**: one login per worker, not per test.
<!-- @endif -->
<!-- @if db -->
- **Database verification** through a read-only client with parameterised queries and polling for async writes.
<!-- @endif -->
- **Independent tests**: <!-- @if ui -->a fresh browser context per test<!-- @endif --><!-- @if ui && api -->, <!-- @endif --><!-- @if api -->unique data and automatic cleanup through the API<!-- @endif -->, so the suite runs fully parallel.
- **Strict quality gate**: type-aware ESLint (catches missing `await`), Prettier, strict TypeScript and an anti-pattern audit run in CI before the tests.
<!-- @if github -->
- **CI** (GitHub Actions): quality job, then tests<!-- @if pw && mfa --> in one job (each 2FA code works only once), with an HTML report<!-- @endif --><!-- @if pw && !mfa --> in parallel jobs, merged into one HTML report<!-- @endif -->; JUnit results uploaded.
<!-- @endif -->
<!-- @if gitlab -->
- **CI** (GitLab): quality stage, then tests<!-- @if pw && mfa --> in one job (each 2FA code works only once), with an HTML report<!-- @endif --><!-- @if pw && !mfa --> in parallel jobs, merged into one HTML report<!-- @endif -->; JUnit shown in merge requests.
<!-- @endif -->
