# Linting, formatting and TypeScript

## ESLint (flat config, `eslint.config.mjs`)

- `@eslint/js` recommended + `typescript-eslint` **recommendedTypeChecked** with `projectService: true`.
  Type-aware rules are the point: they catch what breaks test suites.
- Key rules and why:

| Rule | Catches |
|---|---|
| `@typescript-eslint/no-floating-promises` | missing `await` on actions/assertions: the #1 cause of flaky Playwright tests |
| `@typescript-eslint/await-thenable` | `await` on non-promises (usually a wrong API assumption) |
| `@typescript-eslint/no-misused-promises` | async callbacks where sync is expected (forEach with async) |
| `@typescript-eslint/no-explicit-any` | untyped responses and helpers |
| `@typescript-eslint/consistent-type-imports` | clean imports, no runtime import of types |
| `playwright/missing-playwright-await` | `expect(locator).toBeVisible()` without await |
| `playwright/no-wait-for-timeout`, `no-wait-for-selector`, `no-networkidle`, `no-force-option` | hard waits and hidden bugs |
| `playwright/prefer-web-first-assertions` | `expect(await x.isVisible())` |
| `playwright/no-conditional-in-test`, `no-conditional-expect` | tests whose path depends on state |
| `playwright/no-raw-locators`, `no-nth-methods` (warn) | CSS/XPath and positional locators |
| `jest/no-conditional-expect`, `expect-expect`, `no-focused-tests`, `require-top-level-describe` | weak or accidental Jest tests |

- Plugin rules apply to `tests/**` (and page objects/fixtures for Playwright).
- JS config files are linted without type information (`tseslint.configs.disableTypeChecked`).
- `eslint-config-prettier` last, so ESLint never fights Prettier.
- Disabling a rule inline needs a reason: `// eslint-disable-next-line rule -- why`.

## Prettier

`.prettierrc.json`: single quotes, width 110, trailing commas, LF. `.prettierignore` excludes reports and lock files.
`npm run format` writes, `npm run format:check` verifies (CI). The scaffold formats everything once after install.

## TypeScript (`tsconfig.json`)

- `strict`, `noUncheckedIndexedAccess` (array access may be undefined: forces real checks), `noImplicitOverride`,
  `noUnusedLocals/Parameters`, `noEmit` (runners transpile; `tsc` only type-checks).
- `module: preserve` + `moduleResolution: bundler`: modern resolution without deprecated options.
- `paths` aliases (`@fixtures`, `@pages/*`, `@api/*`...); Playwright reads them natively, Jest via `moduleNameMapper`.

## Scripts

`npm run check` = `format:check && lint && typecheck && audit`: one command, run in CI before tests and by
`scripts/verify.sh`.

## Optional: pre-commit hooks

If the team wants local enforcement: `npm i -D husky lint-staged`, `npx husky init`, then in package.json
`"lint-staged": { "*.{ts,mjs}": ["eslint --fix", "prettier --write"] }` and `npx lint-staged` in `.husky/pre-commit`.
Keep CI as the source of truth; hooks are a convenience.
