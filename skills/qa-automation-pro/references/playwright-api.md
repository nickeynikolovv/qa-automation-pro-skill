# API testing with Playwright (`request`)

Used for `--type ui-api`. Same runner, fixtures and reports as UI tests; API calls also power UI test setup.

## Client setup

- Worker-scoped `apiRequest` fixture: `playwright.request.newContext({ baseURL: env.API_URL, extraHTTPHeaders })`,
  authenticated once per worker (token fetched in `fetchAuthToken`), disposed in teardown.
- `API_URL` keeps a trailing slash and paths are relative (`'users'`). With a leading slash (`'/users'`) the
  base path (`/api/v1`) would be dropped by URL resolution. This is a classic bug: watch for it in review.
- Unauthenticated/other-role calls: create a separate context in the test and dispose it in `finally`.

## Service objects

```ts
export class OrdersApi extends BaseApi {
  createRaw(payload: Partial<NewOrder>) { return this.request.post('orders', { data: payload }); }
  async create(payload: NewOrder): Promise<Order> {
    return this.expectSuccess(await this.createRaw(payload), 201, OrderSchema);
  }
}
```
- `xxxRaw()` returns `APIResponse` for negative tests and header/status checks.
- `xxx()` asserts the success status, validates the schema, returns typed data: for setup and happy paths.
- Track created ids and delete them in fixture teardown (`deleteCreated()`).
- Query params via `{ params }`, JSON via `{ data }`, forms via `{ form }`, files via `{ multipart }`.

## What every endpoint needs (checklist)

| Area | Checks |
|---|---|
| Happy path | correct status (201 vs 200 vs 204), body matches schema, values equal the input, server fields present (id, timestamps) |
| Read-after-write | GET returns what POST/PUT stored; list contains the new item |
| Validation | missing required field, wrong type, empty, too long, invalid format, boundary values: 400/422 + error schema + useful message |
| Not found | unknown id: 404, error schema; malformed id: 400 or 404 (decide, then assert) |
| AuthN | no token / expired / malformed token: 401 |
| AuthZ | valid token, wrong role or another user's resource: 403 (or 404 by design). IDOR checks matter. |
| Idempotency & conflicts | duplicate create (unique email): 409; repeated PUT/DELETE behave as designed |
| Side effects | DB row persisted, event emitted, email queued (verify through the cheapest reliable channel) |
| Headers | `content-type: application/json`, caching/CORS/security headers when they are requirements |
| Lists | pagination (page size, last page, out of range), sorting, filtering, empty result |
| Non-functional (light) | response time budget for key endpoints: `expect(duration).toBeLessThan(800)` as a smoke-level guard, not a load test |

## Assertions

```ts
const response = await usersApi.createRaw(payload);
expect(response.status()).toBe(400);                         // explicit status, not just ok()
const error = await readJson(response, ApiErrorSchema);      // validated error contract
expect(error.message).toMatch(/email/i);                     // meaningful content
expect(response.headers()['content-type']).toContain('application/json');
```
- `await expect(response).toBeOK()` is fine for 2xx-only checks; prefer the exact status when it matters.
- Compare objects with `toMatchObject` (subset) or `toEqual` (exact); never only `toBeTruthy()`.
- Schema validation proves the shape; value assertions prove the behaviour. You need both.

## Contract testing approach

- zod schemas mirror the OpenAPI spec (generate types if the team publishes them; keep zod for runtime checks).
- `.strict()` on critical objects catches unexpected fields (leaking `password`, internal flags).
- Also assert that sensitive fields are absent: `expect(user).not.toHaveProperty('password')`.

## Hybrid UI + API

- Arrange with the API (create user/order), act and assert in the UI, optionally verify in the DB.
- Use `test.step` to make the three phases readable in the report.
- Reuse the API fixtures in UI tests (`newUser`), never duplicate setup through UI clicks.
