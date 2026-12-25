# CI failure triage and flaky tests

A red run is a list of problems, not a list of stack traces. `scripts/triage.mjs` (in every generated project,
no dependencies) turns reports into that list.

```bash
npm run triage                                   # reads reports/junit.xml and reports/results.json
node scripts/triage.mjs run1.xml run2.xml run3.xml   # several runs: finds tests that flip between pass and fail
node scripts/triage.mjs --summary >> "$GITHUB_STEP_SUMMARY"
```
Inputs: Playwright JUnit + JSON reporters (written by every run, local and CI; a `--reporter` flag replaces them), jest-junit. The JSON report knows retries, so
"passed on retry" is reported as flaky. JUnit and JSON from the same run are not double counted.

## Categories (first match wins) and what to do

| Category | Typical cause | Action |
|---|---|---|
| Configuration | missing env var, wrong cwd, bad baseURL | Fix CI variables / run from the project root |
| Environment / network | app down, DNS, refused connection | Check the environment first; do not touch tests |
| Server error (5xx) | backend bug | Report with the request id from the trace |
| Authentication / session | expired session, wrong credentials, lockout | See auth-advanced.md (session length, per-worker login) |
| JavaScript error in the app | uncaught exception (page-error guard) | App bug; or add to `ignoredPageErrors` with a ticket |
| Visual difference | real UI change or unstable render | Open the diff; update the baseline only for intended changes |
| API contract | response no longer matches the schema | Spec changed? regenerate; otherwise an API bug |
| Ambiguous locator | strict mode: 2+ elements matched | Scope the locator (within a component, by role + name) |
| Test lifecycle | page closed, missing `await` | Find the missing `await` / leaked promise |
| Assertion mismatch | wrong value | Read Expected vs Received; app bug or stale expectation |
| Element not found | changed UI, wrong page, loading state | Open the trace at the failure; re-observe the page |
| Test timeout | slow env or a wait on something that never happens | Trace timeline: which step consumed the time |

## Working through a red run

1. `npm run triage`. Start with the biggest group: one root cause often explains most failures.
2. Environment, configuration and 5xx groups first: if the app is broken, test failures are noise.
3. For each remaining group open ONE trace (`npx playwright show-trace <zip>`): DOM snapshot, network, console at
   the failing step. Decide: test bug, app bug, environment.
4. Fix the cause. Never add `waitForTimeout`, raise timeouts, add retries or loosen assertions to get green.
5. App bug: keep the test failing or mark it precisely (`@known-bug` + ticket), see playwright-ui.md.

## Flaky tests

A test is flaky when the same code passes and fails. Prove it, then fix it:
```bash
npx playwright test <file> --repeat-each 20 --retries 0 --workers 4    # reproduce under parallel load
npm run test:stability                                                  # whole suite x5, no retries
```
Usual causes, in order: shared data between tests (unique data from builders), asserting before the app
settled (use web-first assertions on the final state), order dependency (run the file alone and shuffled with
`--fully-parallel`), animations and time (`clock` API), third-party calls (route them), session expiry under
long runs. Quarantine only with an owner and a ticket; a quarantined test is still a failing test.
