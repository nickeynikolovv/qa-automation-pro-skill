# Test design: what to automate, in what order

## Risk-based plan (write it before code, keep it short)

Score each flow: **impact** (money, data loss, legal, many users) x **likelihood** (complex, new, often changed, buggy history).

| Priority | Content | Typical share |
|---|---|---|
| P1 | Critical happy paths: login, sign-up, purchase/checkout, the core feature | first, always `@smoke` |
| P2 | Validation and negative cases, permissions, error handling | second |
| P3 | Edge cases: boundaries, special characters, concurrency, unusual states | if time allows |

Plan format per case: name, preconditions (and how they are created: API/UI/DB), steps, expected result, data.
Keep the first plan to about 10-15 cases. A small, reliable suite beats a large, flaky one.

## Techniques that find bugs

- **Equivalence partitioning**: one test per class of input (valid, empty, wrong type, too long), not per value.
- **Boundary values**: min-1, min, max, max+1 (lengths, amounts, dates, pagination limits).
- **State transitions**: order states (created -> paid -> shipped -> cancelled), invalid transitions must be rejected.
- **Decision tables**: combinations of rules (discount x membership x country). Use data-driven tests.
- **Error guessing**: double submit, back button after submit, expired session, concurrent edits, unicode/emoji, leading/trailing spaces, very long input, HTML/script in text fields.
- **Authorization matrix**: each role x each sensitive action (including "another user's resource": IDOR).

## Where each check belongs (test pyramid for a QA suite)

| Check | Best layer |
|---|---|
| Field validation rules, business rules, error codes | API |
| Permissions / authorization | API (plus one UI check that the control is hidden) |
| Data persisted correctly | API response + DB verification |
| User can complete the flow, UI wiring, navigation | UI (few, high-value E2E tests) |
| Layout/visual regressions | Visual snapshot tests on stable pages |
| Accessibility basics | axe scan on key pages + keyboard navigation on critical forms |

Push checks down to the cheapest reliable layer. A UI test that only verifies validation messages for
10 inputs should be 1 UI test + 10 API cases.

## What not to automate (say it out loud in interviews)

- One-off checks, rapidly changing UI under active design, pure visual judgement.
- Third-party systems you do not own (mock them at the network layer instead: `page.route`).
- Things the unit tests of the dev team already cover well.

## A good test

- Has one reason to fail, and its name says what that reason is.
- Fails when the feature is broken (mentally mutate the feature: would the assertion catch it?).
- Arrange (via API/fixtures) / Act (the behaviour) / Assert (outcome, not implementation).
- Runs alone, in any order, in parallel, repeatedly, on any environment.
