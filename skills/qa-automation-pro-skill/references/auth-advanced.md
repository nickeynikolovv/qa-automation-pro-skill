# Authentication in real-world apps

## Roles

`src/config/roles.ts` (generated) maps each role to its credentials from `.env`:
the first role uses `TEST_USERNAME` / `TEST_PASSWORD`, others `TEST_<ROLE>_USERNAME` / `TEST_<ROLE>_PASSWORD`.
Tests start signed in as `DEFAULT_ROLE`; change it per file or describe:

```ts
test.describe('admin settings', () => {
  test.use({ role: 'admin' });
  test('can change the plan', async ({ settingsPage }) => { /* ... */ });
});
```
- Permission tests: one positive test per role that may do it, one negative test for a role that may not
  (expect the 403 page / hidden control). Do not loop every test over every role.
- Adding a role later: add it to `ROLES`, its two variables to `env.ts`, `.env.example` and the CI secrets.
- Logged-out tests: `test.use({ storageState: { cookies: [], origins: [] } })`.

## Sessions: once per run or per worker

| | `--session setup` (default) | `--session worker` |
|---|---|---|
| Login happens | once per role, in the `setup` project | once per worker per role, lazily (`sessions` fixture) |
| Use when | tests only read account state | tests change account state (settings, cart), or sessions are short |
| Cost | fastest | one login per worker per role |

The setup project annotates a **warning** when a session cookie expires within 10 minutes. Runs longer than
that fail late with login redirects that look like flakiness. Fixes in order of preference: per-worker
sessions, sharding (shorter runs), a longer session lifetime in the test environment. Rewriting cookie
expiry (`expires: -1`) only works when the app checks the session in the browser; a server ends its session
anyway, which then shows up as 401s.

## MFA (TOTP)

With `--mfa yes` (every role) or `--mfa admin` (listed roles only), `logIn()` submits `totp(secret)` from `src/auth/totp.ts` (RFC 6238, verified against the RFC
test vectors in `tests/unit/totp.spec.ts`). The secret is the base32 text behind the authenticator QR code
(ask for "can't scan? enter this key"). One secret per test account, in `.env` and CI secrets.
- Turning 2FA on for a role later: add `totpSecret` to it in `ROLES`, its `..._TOTP_SECRET` to `env.ts`, `.env.example`
  and the CI secrets. `logIn()` does the code step for every role that has a secret.
- Many sites accept each code only once. `freshTotp()` never hands out the same code twice on one machine: a second
  login of the same account waits for the next code (up to 30 s) and extends its timeout. Use it for every real login;
  plain `totp()` is for the wrong-code test. Prefer `--session setup` (fewer logins).
- Parallel CI jobs cannot share that list, so 2FA projects run in one CI job. To split the run, use one account per job.
- Clock drift: CI machines are NTP-synced; if codes fail only locally, check the system clock.
- SMS / email codes: do not automate a phone. Read the code from the provider's test API or a mail sandbox
  (Mailpit, MailHog, Mailosaur) through `request`, or ask for a test-only bypass on non-production.

## SSO / OAuth

- Never drive a third-party identity provider's UI (Google, Microsoft, Okta login pages): they change, rate
  limit and block bots. Use the IdP's test tenant with a password grant / ROPC or a test-only token endpoint,
  then inject the session: `context.addCookies([...])` or `localStorage` via `addInitScript`, and save it with
  `context.storageState({ path })` inside `logIn()`.
- API tests with OAuth client credentials: fetch the token once per worker in the `apiRequest` fixture
  (`POST token_url` with `grant_type=client_credentials`), keep `CLIENT_ID` / `CLIENT_SECRET` in env.
- Keep exactly one UI test that goes through the real login page, so the page itself stays covered.

## CAPTCHA, rate limits, lockout

- CAPTCHA: ask for the provider's test keys on non-production (reCAPTCHA and hCaptcha publish them) or an
  allow-listed test IP. Never try to solve it.
- Lockout after N failed logins: negative login tests use a dedicated account, or unknown users only.
- Rate limits: log in per worker, not per test; reuse sessions.
