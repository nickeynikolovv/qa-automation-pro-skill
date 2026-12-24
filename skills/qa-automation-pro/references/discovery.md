# Discovery: what to ask, how to decide

Ask before building. The answers decide the stack, and the scaffold script needs them as flags.
Use the AskUserQuestion tool (max 4 questions per call, so two calls). Skip anything the user already said.

## Round 1: the system under test

| Question | Options | Maps to |
|---|---|---|
| What are we testing? | UI only / UI + API / API only | `--type ui` / `ui-api` / `api` |
| Does it need a login? | Yes / No | `--auth yes` / `no` |
| Should tests verify data in a database? | No / PostgreSQL / MySQL | `--db none` / `postgres` / `mysql` |
| Which CI? | GitHub Actions / GitLab CI / None | `--ci github` / `gitlab` / `none` |

## Round 2: details (ask only what applies)

| Question | Maps to |
|---|---|
| App URL and API base URL? | `--base-url`, `--api-url` |
| Which test-id attribute does the app use (inspect the DOM)? | `--test-id` (data-testid, data-test, data-qa...) |
| Reporting: built-in HTML + JUnit, or also Allure? | `--reporter html` / `allure` |
| Project name and folder? | `--name`, `--dir` |
| Is there an OpenAPI/Swagger spec? | Source for the zod schemas |
| Test accounts? Can tests create their own data via API? | Auth setup, data strategy |
| Which flows matter most (money, sign-up, core feature)? | P1 of the test plan |

## Decision matrix

| Situation | Stack | Why |
|---|---|---|
| Web UI only | Playwright + TS | Auto-waiting, isolation per test, traces, parallel by default |
| Web UI and its API | Playwright + TS for both | One runner, shared fixtures, API setup for UI tests, hybrid E2E |
| API only (no browser at all) | Jest + Axios + TS | Lightweight, no browser deps, familiar to backend devs, great matchers |
| API only, but the team already uses Playwright | Playwright `request` (`--type ui-api`, then delete the UI layer) | One tool across teams beats the "ideal" tool |
| DB verification | Add `--db` to any type | Read-only checks of what the app persisted |

## Existing project instead of a new one

Do NOT scaffold over an existing suite. Instead:
1. Read `package.json`, the runner config, `tsconfig.json`, the lint config, a few specs and page objects.
2. Run the audit against it: `node <skill-dir>/templates/shared/scripts/audit.mjs --root <project>` (it only
   reads the project; use a temp copy when the skill reached you only as text). For a Selenium/Cypress/WebdriverIO suite, run
   `scripts/legacy-inventory.mjs` instead and follow references/migration.md.
3. Run its checks/tests to get a baseline (what passes, what is flaky).
4. Report the gaps (prioritised), agree with the user what to change, then copy only the useful pieces
   (lint rules, fixtures pattern, schema validation, CI job) from `templates/` and adapt them.
5. Follow the project's existing conventions where they are reasonable; consistency beats taste.
