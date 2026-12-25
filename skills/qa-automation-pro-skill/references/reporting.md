# Reporting

## Playwright

| Where | Reporters | Output |
|---|---|---|
| Local | `list` + `html` + `junit` + `json` | `playwright-report/` (open: `npm run report`); `reports/` for `npm run triage` and `npm run trace` |
| CI (sharded) | `list` + `blob` + `junit` + `json` | `blob-report/` per shard, merged with `npx playwright merge-reports --reporter html ./all-blob-reports`; `reports/junit.xml` for the CI test tab |
| Optional | `allure-playwright` | `allure-results/` -> `npx allure generate ./allure-results -o allure-report` |

Make reports useful:
- `test.step('add product to cart', async () => {...})`: readable steps in HTML/Allure.
- Tags (`{ tag: '@smoke' }`) and annotations (`{ annotation: { type: 'issue', description: 'JIRA-123' } }`).
- Attach evidence: `await testInfo.attach('order', { body: JSON.stringify(order, null, 2), contentType: 'application/json' })`.
- Screenshots and video on failure, traces on failure locally: already configured. Projects with a login record no
  traces in CI, because a trace contains request bodies and cookies. Turn it on (`'on-first-retry'`) only when nobody
  outside the team can open the CI reports; artifacts of a public repository can be downloaded by others.
- Never put secrets in step names, attachments or logs. `fill(password)` does exactly that: Playwright writes the value
  into the step title. Fill passwords with `fillSecret()` from `BasePage` (`npm run audit` checks this).

## Jest

| Reporter | Output |
|---|---|
| `default` | console |
| `jest-junit` | `reports/junit.xml` (CI test tab; GitLab shows it in merge requests) |
| `jest-html-reporters` | `reports/html/index.html` |
| `allure-jest` (optional) | `allure-results/` via `testEnvironment: 'allure-jest/node'` |

## Allure

- Allure 3 CLI is the npm package `allure` (no Java): `npx allure generate ./allure-results -o allure-report`,
  `npx allure open allure-report`. (Allure 2 needs Java and `allure-commandline`.)
- History/trends need the previous report's `history/` folder copied into `allure-results/` before generating
  (store it as a CI artifact or on GitHub Pages / GitLab Pages).

## Flaky test visibility

- CI retries mark tests as "flaky" in the HTML report: review them weekly; each flaky test gets a ticket and a root cause.
- Quarantine only with a tag (`@quarantine`) excluded from the blocking job and run in a non-blocking job,
  never by deleting or `.skip`-ing without a ticket.
