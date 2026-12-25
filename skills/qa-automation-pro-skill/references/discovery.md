# Discovery: what to ask, how to decide

Ask before building. The answers decide the stack, and the scaffold script needs them as flags.
Two AskUserQuestion calls (max 4 questions each), then one short message for the free-text details. Skip
anything the user already said; when they do not care, use the default (bold).

## Round 1: the system under test (AskUserQuestion)

| Question | Options | Maps to |
|---|---|---|
| What are we testing? | UI only / UI + API / API only | `--type ui` / `ui-api` / `api` |
| How do users log in? | No login / **Password** / Password + authenticator code (2FA) | `--auth no` / `--auth yes` / `--auth yes --mfa yes`, or `--mfa admin` for some roles |
| Should tests verify data in a database? | **No** / PostgreSQL / MySQL | `--db none` / `postgres` / `mysql` |
| Which CI? | **GitHub Actions** / GitLab CI / None | `--ci github` / `gitlab` / `none` |

`--mfa` applies to UI projects. SMS or email codes, SSO: references/auth-advanced.md.

## Round 2: options (AskUserQuestion, only what applies)

| Question | Options | Maps to |
|---|---|---|
| Which extras? (UI, multi-select) | **Accessibility suite** / Firefox, Safari and mobile / Visual regression (needs Docker) | `--a11y yes` / `--browsers cross` / `--visual yes`; not picked = `no` / `chromium` / `no` |
| Which test accounts (roles)? (UI + login) | **One user** / User + admin / Other (name them) | `--roles user` / `user,admin` / the list |
| Do tests change account state, or are sessions short? (UI + login) | **No** / Yes | `--session setup` / `worker` |
| Which report? | **HTML + JUnit** / also Allure | `--reporter html` / `allure` |

## Details (one plain message, only what is missing)

- With 2FA and several roles: which roles use it (`--mfa admin`). Never assume all of them do.
- App URL and API base URL (`--base-url`, `--api-url`); must be a test environment.
- Project folder and name (`--dir`, `--name`). Suggest both.
- OpenAPI/Swagger spec, if there is one, and the flows that matter most (P1 of the test plan).

Do not ask for passwords in the chat: the user puts them in `.env` after scaffolding. Find the test-id attribute
(`--test-id`) by inspecting the app instead of asking.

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
