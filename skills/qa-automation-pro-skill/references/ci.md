# CI/CD

Templates: `templates/ci/github/dot-github/workflows/tests.yml`, `templates/ci/gitlab/dot-gitlab-ci.yml`.

**Project in a subfolder** (e.g. `e2e/`): CI only reads the top folder of the repository, so the scaffold writes
`<repo>/.github/workflows/<subfolder>-tests.yml` (or `<repo>/.gitlab-ci.yml`) with the right paths. When the repository
already has a `.gitlab-ci.yml`, the new one stays in the subfolder and the existing one must start it as a child
pipeline (the snippet is at the top of the new file): show the user that change, do not edit their pipeline unasked.

## Pipeline shape (both providers)

```
quality  (npm ci -> npm run check: prettier, eslint, tsc, audit)      fast feedback, no browsers
   │
test     (Playwright: 2 shards in parallel, 1 with 2FA, blob + junit per shard | Jest: one job, junit + html)
   │
report   (Playwright: merge blobs into one HTML report [+ Allure]; always runs, even after failures)
```

## Principles

- **Fail fast**: static checks first; tests only run when the code is lint/type clean.
- **Deterministic installs**: `npm ci` with the lock file; npm cache keyed on `package-lock.json`.
- **Node version** from `.nvmrc` (GitHub `node-version-file`, GitLab image `node:24`).
- **Browsers**: `npx playwright install --with-deps chromium` (only the browsers you run). For speed, use the
  official image `mcr.microsoft.com/playwright:v<same version as @playwright/test>-noble`.
- **Sharding**: `--shard=i/n` + `blob` reporter + `merge-reports`. Scale `n` with suite duration (aim < 10 min per shard).
- **Artifacts always** (`if: !cancelled()` / `when: always`): reports, traces, junit: failures are where you need them.
- **Reachable address**: CI cannot open `localhost`. With a local URL the scaffold leaves `BASE_URL` empty: set the CI
  variable to a deployed test environment.
- **Secrets** as masked CI secrets/variables; config (URLs) as variables. Never echo them.
- **Concurrency**: cancel superseded runs on the same branch (GitHub `concurrency`, GitLab `interruptible`).
- **Triggers**: PRs/MRs + main branch + manual; nightly `@regression` via schedule; smoke on deploy.
- `forbidOnly` in CI so a stray `.only` fails the build; retries only in CI (2), and flaky tests get tickets.

## Environment variables to configure

| Variable | Type | When |
|---|---|---|
| `BASE_URL`, `TEST_ID_ATTRIBUTE` | variable | UI |
| `API_URL` | variable | API |
| `TEST_USERNAME`, `TEST_PASSWORD` | secret (masked) | auth |
| `TEST_<ROLE>_USERNAME`, `TEST_<ROLE>_PASSWORD` | secret (masked) | each extra role, e.g. `TEST_ADMIN_USERNAME` |
| `TEST_TOTP_SECRET`, `TEST_<ROLE>_TOTP_SECRET` | secret (masked) | 2FA: only the roles that use it (`--mfa`) |
| `DATABASE_URL` | secret (masked) | DB checks |

GitHub: Settings -> Secrets and variables -> Actions (`vars.X` / `secrets.X`).
GitLab: Settings -> CI/CD -> Variables (mark secrets Masked; Protected if only for protected branches).

## Useful extras

- Run only changed tests on PRs: `npx playwright test --only-changed=origin/main` (fast pre-check job).
- Smoke job on deploy: `npx playwright test --grep @smoke` triggered by the deployment pipeline.
- Publish the HTML report to GitHub Pages / GitLab Pages for easy sharing.
- Slack/Teams notification on failure of the nightly run.
