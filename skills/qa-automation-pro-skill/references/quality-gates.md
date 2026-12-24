# Quality gates: how the skill checks its own work

Never report work as done on the strength of "it compiles" or "it passed once". Run the gates, read the
output, fix root causes, and report the evidence.

## Gate 1: static (after scaffolding, after every change)

```bash
bash scripts/verify.sh --static        # prettier, eslint (type-aware), tsc, audit, TODO(adapt) count
```
All must pass. Lint/type errors in generated code are bugs in the generation: fix them, do not disable rules.

## Gate 2: behaviour (after implementing a flow)

```bash
npx playwright test tests/<area>/<file>.spec.ts      # or: npx jest tests/<area>/<file>.test.ts
```
- Read failures: Playwright trace / error context; Jest matcher output.
- State the root cause before changing code. Classify: test bug, environment/data, or application bug.
- Application bug: report it (title, steps, expected, actual, evidence) and pin it with a characterisation test
  tagged `@known-bug` (see playwright-ui.md). Never weaken, skip, or `test.fail()` it away.

## Gate 3: mutation sanity check (per new test, mentally or for real)

For each assertion ask: if the feature broke in the most likely way, would this fail?
- Quick real check for a key test: temporarily change the expected value (or the input) and confirm the test fails
  with a clear message, then revert. A test that cannot fail is worse than no test.
- **Default-state trap**: if the page already shows the expected result before the action (list already sorted A-Z,
  checkbox already checked, field already empty), the test passes even when the action is broken. Start from a
  different state first, or also assert that the state changed.

## Gate 4: stability (before calling it done)

```bash
bash scripts/verify.sh                 # static + tests + stability (--repeat 3, retries 0, workers 4)
bash scripts/verify.sh --repeat 10 --grep @smoke   # deeper check on critical tests
```
Any failure in any repetition = flaky = not done. Fix the cause (data collision, non-unique locator,
missing wait-for-condition, order dependency), never with a sleep or retries.

## Gate 5: self-review checklist

UI
- [ ] Every locator is role/label/text/test-id based and was observed in the real app
- [ ] No hard waits, `force`, `networkidle`, `waitForSelector`, snapshot assertions
- [ ] Page objects contain no assertions; tests assert business outcomes
- [ ] Login handled once (storageState); login tests start logged out

API
- [ ] Every response: explicit status + schema validation + meaningful value checks
- [ ] Negative cases: validation, 401, 403/404, conflicts where relevant
- [ ] Relative endpoint paths; no secrets logged; created data cleaned up

DB
- [ ] Read-only, parameterised, SQL in `src/db/queries`, polled when asynchronous, pool closed

General
- [ ] Tests independent, parallel-safe, unique data, no order dependency
- [ ] Names describe behaviour; tags on critical tests
- [ ] No `any`, `@ts-ignore`, `.only`, commented-out tests, `console.log`
- [ ] No `TODO(adapt)` left (`bash scripts/verify.sh --strict` passes)
- [ ] README/CLAUDE.md still accurate (commands, env vars)

## Gate 6: independent review

Run the `qa-test-reviewer` skill on the diff (read-only, as a subagent when possible). Address every Blocker and Major finding,
re-run Gate 4, and list in the final report which findings were fixed and which were consciously left (why).

## Final report format

```
Built: <stack> for <app>, <n> tests (<P1>/<P2>/<P3>), tags: @smoke <n>
Evidence: verify.sh passed: format, lint, types, audit, tests <n>/<n>, stability x<r> with 0 failures
Bugs found in the app: <list with evidence> (each pinned by a @known-bug characterisation test)
Not covered (and why): <list>
Reviewer: <n> findings, <fixed>, <left with reason>
Next steps: <CI secrets to set, cross-browser, visual, perf>
```
