# Scaffolding a project (Phase 2)

The project is built in three moves: **plan** (render.mjs tells you which templates are needed), **stage** (you copy them into
the project), **build** (render.mjs verifies and renders them). render.mjs only reads and writes the target
project folder (and the CI file in the top folder of its repository, when the project is in a subfolder).

## 1. Plan

Run `<skill-dir>/scripts/render.mjs` (or, when the skill files reached you only as text, a copy written to a
temporary file such as `/tmp/qa-render.mjs`; never into the user's repo):

```bash
node <skill-dir>/scripts/render.mjs plan --dir <project> --type ui-api --name <slug> \
  --auth yes --roles user,admin --session setup --mfa no \
  --db none --ci github --reporter html \
  --browsers chromium --visual no --a11y yes \
  --base-url https://app.example.com --api-url https://app.example.com/api/v1 --test-id data-testid
```

| Option | Values (default) | Notes |
|---|---|---|
| `--type` | `ui`, `ui-api`, `api` | `api` = Jest + Axios; the others = Playwright |
| `--auth` | `yes` (default), `no` | |
| `--roles` | `user` | Comma list, lowercase. First = default role. UI + auth only |
| `--session` | `setup` (default), `worker` | `worker`: per-worker login (state-changing tests, short sessions) |
| `--mfa` | `no`, `yes`, role names | TOTP second factor (authenticator-app style). `yes` = every role; `--mfa admin` = only that role |
| `--db` | `none`, `postgres`, `mysql` | Read-only verification |
| `--ci` | `github`, `gitlab`, `none` | |
| `--reporter` | `html`, `allure` | JUnit is always written; Playwright adds JSON |
| `--browsers` | `chromium`, `cross` | `cross` adds Firefox, WebKit, Pixel 7, iPhone 14 |
| `--visual` | `no`, `yes` | Screenshot tests in the pinned Docker image (Docker required) |
| `--a11y` | `yes`, `no` | WCAG 2.1 A/AA suite of key pages |

UI-only options are rejected for `--type api`; `--roles/--session/--mfa` need `--auth yes`. The output lists
every template file to stage and the exact `build` command.

## 2. Stage

For each listed path `<layer>/<file>`, copy the skill's `templates/<layer>/<file>` to
`<project>/.qa-scaffold/<layer>/<file>`, **byte for byte**:
- Copy, do not render: keep every `// @if`, `# @if`, `<!-- @if -->` line and every `{{PLACEHOLDER}}`.
- Keep the `dot-` names (`dot-gitignore`, `dot-github/...`): build turns them into dotfiles.
- Do not format, fix, reorder or "improve" anything; differences are caught by the hash check.

When the skill is installed on disk, stage everything in one command (same options as the plan; set
`SKILL` to `<skill-dir>` and `P` to the project folder):
```bash
node "$SKILL/scripts/render.mjs" plan --dir "$P" <options> | grep -E '^  [^ ]+$' | while read -r f; do
  mkdir -p "$P/.qa-scaffold/$(dirname "$f")" && cp "$SKILL/templates/$f" "$P/.qa-scaffold/$f"; done
```

## 3. Build

Run the `build` command the plan printed (same options). It:
1. checks every staged file exists and matches the template hash. On `missing` or `differs`, copy exactly
   those files again and re-run build. Never edit render.mjs or the hashes to get past this;
2. keeps an existing README, LICENSE, `.gitignore`, `.gitattributes` and `.claude/`: the generated guide goes to
   `TESTING.md` and missing `.gitignore` entries are appended. Any other file stops the build, and the message lists
   what `--force` would replace. Never use `--force` without showing that list to the user and getting a yes; prefer
   a new subfolder (e.g. `e2e/`);
3. renders the conditional blocks, writes `package.json` and `.env` (from `.env.example`). In a subfolder of a
   git repository the CI file goes to the top folder (references/ci.md);
4. fails if any directive or placeholder survived; removes `.qa-scaffold/`;
5. prints the install commands and the `TODO(adapt)` count.

## 4. Install and prove the skeleton

From the project folder (tell the user these install packages from npm):
```bash
npm install --save-dev --no-fund --no-audit <the list build printed>
npx playwright install chromium            # or "chromium firefox webkit" with --browsers cross
npx prettier --write . --log-level warn
npm run check                              # format, lint, types, audit: must pass before writing tests
```
A failing `check` on a fresh scaffold is a skill bug: report it with the output, do not paper over it.

## Extending an existing project

Do not scaffold over it. Read the relevant template from `templates/` and adapt it by hand, resolving the
conditional blocks yourself for the project's situation (keep its conventions), then run its own checks.
