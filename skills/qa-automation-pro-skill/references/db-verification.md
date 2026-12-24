# Database verification

Purpose: prove the application persisted the right thing (or did not), where the API/UI cannot show it:
audit columns, soft deletes, normalisation, derived values, side tables, encryption at rest.

## Rules

1. **Read-only access.** Use a DB user with SELECT rights only. Tests create state through the API/UI;
   the database is the witness, not the actor. (Exception: a dedicated, documented seed step for reference data.)
2. **Parameterised queries only**: `$1` (PostgreSQL) / `?` (MySQL). Never interpolate values into SQL.
3. **SQL lives in `src/db/queries/`**, as typed functions (`findUserByEmail(db, email): Promise<UserRow | undefined>`).
   Tests never contain SQL strings.
4. **Poll for asynchronous writes** (queues, workers, replicas):
   - Playwright: `await expect.poll(() => findUserByEmail(db, email), { timeout: 10_000 }).toMatchObject({...})`
   - Jest: `await pollUntil(() => findUserByEmail(db, email), (row) => row !== undefined)`
5. **Lifecycle**: one small pool per worker (`max: 2`), closed in teardown; statement timeout set; fail fast with
   `SELECT 1` on connect.
6. **Fail loudly** when `DATABASE_URL` is missing for a test that needs it. Do not silently skip DB checks:
   a skipped verification looks like a pass in the report.
7. **Map columns explicitly** (`first_name` vs API `firstName`) and compare the meaningful fields.
8. **Privacy**: never log full rows containing personal data or secrets; assert on them instead.

## What to verify

| Scenario | DB check |
|---|---|
| Create | row exists with the submitted values, defaults applied (status = 'active'), timestamps set |
| Update | changed columns updated, untouched columns unchanged, `updated_at` moved forward |
| Delete | row gone, or soft-deleted (`deleted_at` set) as designed; related rows handled (cascade/orphan) |
| Security | password stored hashed (not equal to the input, looks like bcrypt/argon2), tokens not stored in plain text |
| Business rules | stock decremented once, totals and tax calculated correctly, audit log row written |
| Negative | rejected request left no partial row behind |

## In CI

- Provide `DATABASE_URL` as a masked secret pointing at the test environment's database (read-only user).
- If the database is only reachable from inside a private network, run DB-tagged tests in a job that has
  network access (self-hosted runner / GitLab runner in the VPC), and keep `@db` tests selectable by tag.
