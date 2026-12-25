# QA Automation for Claude Code

This repo adds two **skills** and a **reviewer agent** to [Claude Code](https://claude.com/claude-code). With them,
Claude builds professional test automation, migrates legacy suites, explains red CI runs and reviews test code the
way a senior QA engineer would, and proves its work with quality gates instead of claiming it.

<p align="center">
  <img src="docs/demo.gif" alt="How it works: install with two commands, ask in plain words, Claude builds the framework and runs the quality checks, then you run the suite" width="720">
</p>

| Component | What it does |
|---|---|
| **`qa-automation-pro-skill`** skill | Builds and extends frameworks, migrates Selenium/Cypress/WebdriverIO suites, triages failing CI runs, generates contract tests from OpenAPI and maps requirements to tests |
| **`qa-automation-reviewer`** agent | A read-only reviewer for test code. It runs the checks, verifies every finding and returns a prioritised report with fixes and a scorecard |
| **`qa-test-reviewer`** skill | The same review as a skill, for tools without agents |

## What it can do

| You ask for... | You get |
|---|---|
| A new framework | Playwright + TypeScript (UI, UI+API) or Jest + Axios (API): page objects, fixtures, validated config, type-aware ESLint, Prettier, GitHub Actions or GitLab CI, HTML/JUnit/Allure reports |
| Real-world login | Several roles, sessions once per run or per worker, two-factor login with authenticator (TOTP) codes for all or only some roles, also on sites that accept each code only once, warnings for sessions that expire mid-run, guidance for SSO, CAPTCHA and lockouts |
| API contracts | Zod schemas and an operations map generated from an OpenAPI 3.0/3.1 spec, contract tests, an API coverage report |
| Visual, accessibility, browsers | Screenshot tests in the pinned Playwright Docker image, a WCAG 2.1 AA suite with a report, Firefox, WebKit and mobile projects |
| A red CI run explained | Failures grouped by root cause, flaky tests found across runs, a summary in the CI job page |
| Requirements coverage | A traceability matrix from `@REQ-1` test tags, with a CI gate for uncovered or failing P1 requirements |
| A legacy suite migrated | An inventory of the Selenium/Cypress/WebdriverIO suite (tests, hard waits, XPath, custom commands), a migration order, mapping tables and a parity report |
| PostgreSQL / MySQL checks | Read-only, parameterised, polled data verification |

Every generated project also contains its own tools: `verify.sh` (quality gate), `audit.mjs` (anti-patterns),
`triage.mjs` and `trace-matrix.mjs`, plus `openapi-gen.mjs` in API projects and `visual.sh` in visual projects. A
project `README.md` and `CLAUDE.md` make future AI work follow the same rules.

**Works in an existing repo.** Your README, LICENSE and `.gitignore` entries are kept (the test guide then goes to
`TESTING.md`). If the folder already has other project files, use a subfolder such as `e2e/`: the GitHub Actions workflow
still goes to the top folder of the repo, where GitHub looks for it.

**Keeps login passwords out of CI reports.** Projects with a login don't record traces in CI, because traces contain
request data and cookies. Projects made with 2.0.0 don't have this yet: ask Claude to apply the 2.0.1 login and trace
changes, and change the test password if other people could open your CI reports.

## Install

**Option 1: as a Claude Code plugin**

```
/plugin marketplace add nickeynikolovv/qa-automation-pro-skill
/plugin install qa-automation-pro-skill@qa-automation-pro-skill
```

**Option 2: install script**

```bash
git clone https://github.com/nickeynikolovv/qa-automation-pro-skill.git
cd qa-automation-pro-skill
./install.sh                      # for all your projects (~/.claude)
./install.sh --project ~/my-app   # for one project (commit its .claude/ folder to share it)
./install.sh --link               # symlink, so edits in this repo apply right away
```

Start a new Claude Code session after installing.

**Update**

| Installed with | To update |
|---|---|
| Plugin | In a terminal, run the two commands below, then start a new session |
| `./install.sh --link` | `git pull` in this repo, then start a new session |
| `./install.sh` (copy) | `git pull`, run `./install.sh` again, then start a new session |

```bash
claude plugin marketplace update qa-automation-pro-skill                   # fetch the latest catalog
claude plugin update qa-automation-pro-skill@qa-automation-pro-skill       # install the new version
```

Projects generated earlier keep the templates they were created with.

**From version 1.x:** the main skill was called `qa-automation-framework`. Run `./install.sh` again, with
`--link` if you used it before (it removes the old skill), or uninstall the old plugin and install the new one.

**Uninstall**

```bash
claude plugin uninstall qa-automation-pro-skill@qa-automation-pro-skill    # installed as a plugin
./install.sh --uninstall                                                   # installed with the script
```

## Use

Just ask:

```
> Set up test automation for https://shop.example.com: UI and API, customer and admin roles, admin uses 2FA, GitHub Actions
> Migrate our Cypress suite in ./cypress to Playwright
> CI is red, the reports are in ./reports: what broke?
> Generate contract tests from docs/openapi.yaml
> Which requirements in docs/requirements.csv have no tests?
> Review the tests I changed on this branch with the qa-automation-reviewer agent
```

To be sure a new project gets an independent review, add: *"When you're done, review the tests with the
qa-automation-reviewer agent and fix what it finds."*

For a new framework Claude asks two short rounds of questions (type, login, database, CI; then extras, roles,
sessions and reports) and for the app's URL, plans the files, copies the templates, verifies them by hash and renders the
project, then explores the real app, writes a risk-based plan, implements it flow by flow and runs the gates.

**In a generated project** (run every command from the project root)

| Command | What it does |
|---|---|
| `npm test` | Run all tests |
| `npm run check` | Format check, lint, typecheck, anti-pattern audit |
| `npm run verify` | `check` + tests + 3 stability runs: the definition of done |
| `npm run triage` | Group the last run's failures by root cause, list flaky tests |
| `npm run trace` | Requirements traceability matrix |
| `npm run gen:api -- docs/openapi.yaml` | API projects: regenerate the zod contract from the spec (`api:coverage` for coverage) |
| `npm run test:visual` | Visual projects: screenshot comparison in Docker (`test:visual:update` for new baselines) |
| `npm run report` | Open the last HTML report (Playwright projects) |

## How it checks its own work

1. **Static gate**: Prettier, type-aware ESLint, `tsc`, anti-pattern audit
2. **Behaviour**: each new spec is run, and failures are diagnosed from traces. Bugs in the app are reported, not hidden
3. **Mutation check**: key tests are shown to fail when the feature is broken
4. **Stability**: the suite runs repeatedly with no retries, so any flaky result means the work isn't done
5. **Traceability**: every P1 requirement verified, or listed as a gap with the reason
6. **Independent review** by the reviewer agent; Blocker and Major findings are fixed. Claude may skip this step to save
   usage unless you ask for it (see [Use](#use)), and says so in its summary

It never makes a test pass by adding waits, retries, skips, weaker assertions or higher diff tolerances.
Generated CI configs do allow up to 2 retries, so one unlucky run doesn't block a merge. But a test that passes
only on retry is reported as flaky by `npm run triage`, and the local stability gate always runs with retries off.

## Repository layout

```
.claude-plugin/                 plugin + marketplace manifests
agents/qa-automation-reviewer.md
skills/qa-automation-pro-skill/
  SKILL.md                      modes, workflow, rules, script reference
  references/                   loaded when needed: scaffolding, discovery, architecture, test design, Playwright
                                UI/API, Jest + Axios, DB, auth (roles, sessions, MFA, SSO), OpenAPI contracts,
                                visual/a11y/cross-browser, CI triage, requirements, migration, lint, reporting,
                                CI, quality gates
  scripts/
    render.mjs                  plan / build: verifies the copied templates and renders the project
    explore.mjs                 maps pages (a11y tree, test ids, forms, XHR) when the MCP browser is not available
    legacy-inventory.mjs        inventory and migration order of a legacy test suite
  templates/                    template layers copied into generated projects
skills/qa-test-reviewer/SKILL.md
install.sh
```

## Requirements

Node.js 20.12+ (24 recommended), npm and Claude Code. Docker only for visual regression tests. The Playwright MCP
server is optional but recommended, so Claude can look at the real app:
`claude mcp add playwright npx @playwright/mcp@latest`.

Generated projects install the latest versions of their dependencies, and the quality gate checks that the
project compiles and lints cleanly with them.

**Windows:** the install script and `npm run verify` are bash scripts, so use WSL or Git Bash. Developed and
tested on macOS; not tested on Windows yet.

## Time and cost

A job takes minutes, not seconds, because Claude explores the app, runs the tests several times and checks the result.
Two real examples, with usage at API prices:

| Job | Time | Claude usage |
|---|---|---|
| New UI project: login, cart and accessibility (9 tests, plus the login step) | about 6 min | $1.74 |
| Small Cypress migration (4 tests) | about 5 min | $0.99 |

Larger apps and suites take longer. The skill itself is free. With a Claude subscription, this normally counts towards
your plan's limits instead of being billed separately.

## Questions and problems

[Open an issue](https://github.com/nickeynikolovv/qa-automation-pro-skill/issues) with what you asked, what
happened and the output of the failing command. Remove passwords and tokens first.

## License

[MIT](LICENSE): free to use, change and share.
