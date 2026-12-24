# API testing with Jest + Axios

Used for `--type api` (no browser in the project).

## Client

- `createHttpClient({ token })`: axios instance with `baseURL`, `timeout`, `Accept`, bearer token, and
  `validateStatus: () => true` so axios never throws on 4xx/5xx and every test asserts the status explicitly.
- Logging (`HTTP_DEBUG=1`) prints method, URL and status only: never headers or bodies (secrets, PII).
- Token cached in `process.env` per Jest worker (`tests/support/api.ts`): one login per worker, not per file.
- Relative paths (`'users'`) with a trailing-slash `API_URL` keep base paths like `/api/v1/`.

## Services

Same convention as the Playwright variant: `createRaw()` returns `AxiosResponse<unknown>`, `create()` checks
status + schema and returns typed data; created ids are tracked and removed in `afterAll(() => service.deleteCreated())`.

## Custom matchers (tests/support/jest.setup.ts)

```ts
expect(response).toHaveStatus(201);            // failure shows METHOD URL, expected/actual status and body
expect(response.data).toMatchSchema(UserSchema); // failure lists every mismatching field path
```
Typed through `declare module 'expect'` in `tests/support/matchers.d.ts`; tests import from `@jest/globals`.

## Structure of a test file

```ts
describe('Orders API', () => {
  let orders: OrdersService;
  beforeAll(async () => { orders = new OrdersService(await apiClient()); });
  afterAll(async () => { await orders.deleteCreated(); });

  it('creates an order @smoke', async () => { ... });
  it.each([...cases])('rejects an order $name', async ({ payload, status }) => { ... });
});
```
- One top-level `describe` per resource, max 2 levels deep, hooks at the top.
- `it.each` with object rows and `$name` titles for validation matrices.
- No conditional expects (`jest/no-conditional-expect`); split into separate tests instead.
- Async assertions: `await expect(promise).resolves.toEqual(...)` / `.rejects.toThrow(...)`: always awaited.

## Runner configuration (jest.config.mjs)

- `@swc/jest` transform: fast, strips types; `npm run typecheck` does the type checking.
- `moduleNameMapper` mirrors the tsconfig `paths` aliases (keep them in sync).
- `testTimeout: 30_000`; `maxWorkers: 2` in CI (APIs often rate-limit), `50%` locally.
- Reporters: default + `jest-junit` (CI test tab) + `jest-html-reporters` (human-readable report); Allure via
  `testEnvironment: 'allure-jest/node'` when chosen.
- Stability: run the suite several times (`npm run test:stability`); there is no built-in repeat in Jest.

## Endpoint checklist

Use the same checklist as `playwright-api.md` ("What every endpoint needs"). It is tool-independent.
