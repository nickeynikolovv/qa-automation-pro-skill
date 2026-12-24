# Framework architecture

## Layers (dependencies point downwards only)

```
tests/            What is verified. Readable as a specification. Assertions live here.
  │
fixtures/         Wiring: builds page objects, API clients, DB clients, test data; setup + teardown.
  │
pages/ api/ services/   How to talk to the system: page objects, components, API service objects.
  │
schemas/ data/ db/      Contracts (zod), test data builders, read-only DB queries.
  │
config/ utils/          Validated env config, small generic helpers.
```

Rules:
- Tests never build URLs, SQL, selectors or raw requests themselves: they call the layer below.
- Lower layers never import tests or fixtures.
- No "utils" dumping ground: a helper belongs to the layer it serves.
- Path aliases (`@pages/*`, `@api/*`, `@fixtures`) instead of `../../..` imports.

## Playwright project (ui / ui-api)

```
playwright.config.ts        projects: setup (auth), unit, api, chromium [+ firefox, webkit, mobile], visual
src/config/env.ts           zod-validated env; the only place that reads process.env
src/config/roles.ts         generated: ROLES (credentials per role), DEFAULT_ROLE, storageStateFor(role)
src/auth/                   login.ts (logIn(page, role), MFA step), session.ts (expiry warning), totp.ts
src/fixtures/index.ts       test.extend: role option, storageState per role (setup or per-worker sessions),
                            page-error guard, page objects, apiRequest (worker), usersApi, newUser, db (worker)
src/pages/                  BasePage + one class per page; components/ scoped to a root locator
src/api/                    BaseApi + one service per resource; responses.ts (readJson, ensureStatus); auth.ts
src/schemas/                zod schemas per resource = API contract; generated/ from OpenAPI (npm run gen:api)
src/data/builders/          buildX(overrides) with unique values
src/db/                     DbClient (read-only), queries/
src/utils/                  a11y.ts, schema.ts
tests/setup/                auth.setup.ts (logs in once per role, saves storageState; warns on short sessions)
tests/ui/  tests/api/  tests/e2e/   specs grouped by area, then by feature
tests/a11y/  tests/visual/  tests/unit/   accessibility scans, screenshot tests (Docker only), pure-logic tests
docs/requirements.csv       requirement ids for the traceability matrix
scripts/                    verify.sh, audit.mjs, triage.mjs, trace-matrix.mjs, openapi-gen.mjs, visual.sh
```

## Jest + Axios project (api)

```
jest.config.mjs             swc transform, path aliases, junit + html reporters
src/config/env.ts           zod-validated env
src/clients/HttpClient.ts   axios factory: baseURL, timeout, auth header, validateStatus: () => true
src/services/               BaseService + one service per resource; AuthService
src/schemas/  src/data/  src/db/  src/utils/poll.ts
tests/support/              jest.setup.ts (custom matchers), matchers.d.ts, api.ts (clients, token cache)
tests/api/                  *.test.ts
```

## Design principles (and how to explain them)

| Principle | Implementation | Why it matters |
|---|---|---|
| Isolation | Fresh context per test, unique data from builders, cleanup in teardown | Parallel runs, no order dependency, reproducible failures |
| Fast setup | API for preconditions, UI only for the behaviour under test; login once via storageState | 5-10x faster suites, fewer flaky UI steps |
| Contract safety | zod schema on every response | Field-level failure messages, catches silent API drift |
| Fail loudly, early | Env validated at start; DB fixture throws if DATABASE_URL missing; ensureStatus with body | No silent skips, no misleading green builds |
| Readable failures | Assertion messages, test.step, custom matchers (toHaveStatus) | Faster triage, report readable by non-authors |
| Config over code | BASE_URL / API_URL / credentials from env | Same suite on local, staging, CI |
| Guard rails | Type-aware ESLint, audit script, strict TS | Bad patterns (missing await, sleeps, any) cannot merge |

## Naming

- Files: `LoginPage.ts`, `UsersApi.ts`, `users.api.spec.ts`, `checkout.spec.ts`, `user.builder.ts`, `user.schema.ts`.
- Tests describe behaviour, not steps: `'rejects a coupon that has expired'`, not `'test coupon 3'`.
- `describe` = feature or endpoint; max 2 levels deep.
- Locator properties are nouns (`submitButton`), actions are verbs (`submit()`, `addToCart(name)`).

## Test data strategy

1. Create what the test needs, through the API, with unique values (`buildUser()`), inside the test or a fixture.
2. Clean up in fixture teardown (runs even when the test fails), track created ids in the service.
3. Shared read-only reference data (countries, products) may be seeded once, never mutated by tests.
4. Never depend on data created by another test. Never rely on test order.
5. Secrets come from env / CI secrets; never commit them; never log them.

## Tags and test selection

- `@smoke`: critical paths, run on every commit (minutes).
- `@regression`: full suite, nightly or before release.
- `@a11y`, `@db`, `@visual`: by concern, so they can be run or excluded on purpose.
- Playwright: `test('...', { tag: '@smoke' }, ...)` + `--grep @smoke` (string literals: the lint rule
  `playwright/valid-test-tags` validates them); Jest: tag in the title + `-t @smoke`.
