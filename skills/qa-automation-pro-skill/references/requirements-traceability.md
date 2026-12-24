# Requirements to tests

## From requirements to a test plan

Input: user stories, acceptance criteria, a ticket export, a PRD. For each requirement:
1. Give it an id (use the ticket key: `AUTH-12`) and a priority (P1 = money, security, data loss, core flow).
2. Derive test cases with the techniques in test-design.md: one positive path, the negative cases that matter,
   boundaries for every limit, state transitions for workflows.
3. Decide the cheapest layer that proves it: API test for rules and data, UI test only for what the user does.
4. Write the list into `docs/requirements.csv` (`id,title,priority,source`) and the plan into the PR.

Ambiguous acceptance criteria are questions for the user or the product owner, not guesses. List them.

## Linking tests

Tag every test with the requirement ids it proves:
```ts
test('locks the account after 5 wrong passwords', { tag: ['@AUTH-12'] }, async ({ loginPage }) => { ... });
test.describe('checkout', { tag: '@CHK-3' }, () => { ... });      // applies to every test inside
it('rejects a duplicate email @USERS-7', async () => { ... });     // Jest: in the name
```

## The matrix

```bash
npm run trace                               # reports/traceability.md from tags + last JUnit results
node scripts/trace-matrix.mjs --strict      # exit 1 if a P1 requirement is not covered or failing (CI gate)
```
Statuses: VERIFIED (tests exist and passed), FAILING, NOT RUN (tests exist, no results), NOT COVERED. Also
listed: orphan tags (ids not in the CSV: typo or missing requirement) and untagged tests.

How to report it: "P1: 14/15 verified, AUTH-9 not covered (needs a lockout account)". Coverage by count is not
quality: one shallow test tagged with five ids is still one test; review the tests behind each P1.
