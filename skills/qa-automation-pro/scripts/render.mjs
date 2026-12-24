#!/usr/bin/env node
/**
 * QA Automation renderer. Self-contained: reads and writes only the target project folder, no network.
 *   node render.mjs plan  [options]   list the templates to stage + devDependencies
 *   node render.mjs build [options]   verify staged files (hash), render the project, remove .qa-scaffold/
 * Claude copies each planned template verbatim to <dir>/.qa-scaffold/<layer>/<file>. Nothing is installed:
 * build prints the install commands. Options: see SKILL.md (Phase 2) or run with no arguments.
 */
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';

// MANIFEST:BEGIN (generated: layer -> file -> content hash)
const MANIFEST = {
  "shared": {"CLAUDE.md":"efabf574","README.md":"72bb27bf","docs/requirements.csv":"cad625ac","dot-editorconfig":"84d865eb","dot-env.example":"563be853","dot-gitignore":"75999354","dot-nvmrc":"c2356069","dot-prettierignore":"1a291e0b","dot-prettierrc.json":"1883cbfd","scripts/audit.mjs":"9a2e2f1a","scripts/trace-matrix.mjs":"07f72612","scripts/triage.mjs":"c4660ab4","scripts/verify.sh":"890ab619","src/config/env.ts":"8b173c68","src/data/builders/user.builder.ts":"7c1e1ce5"},
  "playwright/core": {"eslint.config.mjs":"bdf4a799","playwright.config.ts":"7003c182","src/fixtures/index.ts":"2b6f391b","tsconfig.json":"f74c3fde"},
  "playwright/ui": {"src/pages/BasePage.ts":"7c5e4c0f","src/pages/HomePage.ts":"582d80ac","src/pages/LoginPage.ts":"9c62eaa9","src/pages/components/BaseComponent.ts":"ba84b127","src/pages/components/HeaderComponent.ts":"0e55c06e","src/utils/a11y.ts":"786e465a","tests/ui/home.spec.ts":"93e64cf0","tests/ui/login.spec.ts":"8c5745f4"},
  "playwright/auth": {"src/auth/login.ts":"83ec862a","src/auth/session.ts":"e9feedb6","src/auth/totp.ts":"ff18eddd","tests/setup/auth.setup.ts":"71a0b388","tests/unit/totp.spec.ts":"a119eedf"},
  "playwright/api": {"src/api/BaseApi.ts":"dd80304f","src/api/UsersApi.ts":"60632b46","src/api/auth.ts":"3664fbb3","src/api/responses.ts":"c532a210","tests/api/users.api.spec.ts":"01d07fc4"},
  "playwright/e2e": {"tests/e2e/user-journey.spec.ts":"06201d6f"},
  "playwright/visual": {"scripts/visual.sh":"318808b9","tests/visual/pages.spec.ts":"e65a6aa4"},
  "playwright/a11y": {"tests/a11y/key-pages.spec.ts":"ba6527de","tests/a11y/known-violations.ts":"88886c12"},
  "jest/core": {"eslint.config.mjs":"1137f904","jest.config.mjs":"9a3f860a","src/clients/HttpClient.ts":"cb36fbba","src/services/AuthService.ts":"4eaebf30","src/services/BaseService.ts":"557adcf6","src/services/UsersService.ts":"bcae97dd","src/utils/poll.ts":"4b778637","tests/api/users.test.ts":"894705b2","tests/support/api.ts":"133d8b06","tests/support/jest.setup.ts":"ba2e662a","tests/support/matchers.d.ts":"067d277b","tsconfig.json":"18168678"},
  "api-common": {"scripts/openapi-gen.mjs":"ba26ab89","src/schemas/auth.schema.ts":"d25f609e","src/schemas/user.schema.ts":"a80882cf","src/utils/schema.ts":"78e7b968"},
  "db": {"src/db/DbClient.ts":"8ca0f9a9","src/db/queries/users.queries.ts":"aa208b17"},
  "ci/github": {"dot-github/workflows/tests.yml":"6e9307cf"},
  "ci/gitlab": {"dot-gitlab-ci.yml":"302eca18"},
};
// MANIFEST:END

const STAGING = '.qa-scaffold';
const CHOICES = {
  type: ['ui', 'ui-api', 'api'], auth: ['yes', 'no'], session: ['setup', 'worker'], mfa: ['yes', 'no'],
  db: ['none', 'postgres', 'mysql'], ci: ['github', 'gitlab', 'none'], reporter: ['html', 'allure'],
  browsers: ['chromium', 'cross'], visual: ['yes', 'no'], a11y: ['yes', 'no'],
};
const DEFAULTS = {
  dir: '.', auth: 'yes', roles: 'user', session: 'setup', mfa: 'no', db: 'none', ci: 'github', reporter: 'html',
  browsers: 'chromium', visual: 'no', a11y: 'yes', 'base-url': 'https://example.com', 'api-url': 'https://api.example.com', 'test-id': 'data-testid',
};
const BOOLEAN = new Set(['force', 'keep-staging']);
const UI_ONLY = ['roles', 'session', 'mfa', 'browsers', 'visual', 'a11y'];

const fail = (message, code = 1) => {
  console.error(`\n✖ ${message}\n`);
  process.exit(code);
};

function parse(argv) {
  const [command, ...rest] = argv;
  if (!['plan', 'build'].includes(command)) fail('Usage: node render.mjs plan|build --type ui|ui-api|api [options]', 2);
  const given = {};
  for (let i = 0; i < rest.length; i++) {
    const [key, inline] = rest[i].replace(/^--/, '').split(/=(.*)/s, 2);
    if (!rest[i].startsWith('--')) fail(`Unexpected argument "${rest[i]}"`, 2);
    if (BOOLEAN.has(key)) given[key] = true;
    else if (key in DEFAULTS || key === 'type' || key === 'name') {
      const value = inline ?? rest[++i];
      if (value === undefined || value.startsWith('--')) fail(`--${key} needs a value`, 2);
      given[key] = value;
    } else fail(`Unknown option --${key}`, 2);
  }
  if (!given.type) fail('--type is required (ui | ui-api | api)', 2);
  if (given.type === 'api') for (const key of UI_ONLY) if (key in given) fail(`--${key} applies to UI projects only`, 2);
  if (given.auth === 'no') for (const key of ['roles', 'session', 'mfa']) if (key in given) fail(`--${key} needs --auth yes`, 2);
  const options = { ...DEFAULTS, ...given };
  options.name ??= basename(resolve(options.dir));
  for (const [key, valid] of Object.entries(CHOICES)) if (!valid.includes(options[key])) fail(`Invalid --${key} "${options[key]}". Valid: ${valid.join(', ')}`, 2);
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(options.name)) fail(`Invalid --name "${options.name}" (lowercase, digits, . _ -)`, 2);
  for (const key of ['base-url', 'api-url']) if (!/^https?:\/\/\S+$/.test(options[key])) fail(`--${key} must be an http(s) URL`, 2);
  options.roleList = [...new Set(options.roles.split(',').map((role) => role.trim()).filter(Boolean))];
  for (const role of options.roleList) if (!/^[a-z][a-z0-9]*$/.test(role)) fail(`Invalid role "${role}" (e.g. user,admin)`, 2);
  return { command, options };
}

function buildPlan(options) {
  const ui = options.type !== 'api';
  const api = options.type !== 'ui';
  const auth = options.auth === 'yes';
  const flags = {
    ui, api, pw: ui, jest: !ui, auth, db: options.db !== 'none', postgres: options.db === 'postgres', mysql: options.db === 'mysql',
    ci: options.ci !== 'none', github: options.ci === 'github', gitlab: options.ci === 'gitlab', allure: options.reporter === 'allure',
    worker: ui && auth && options.session === 'worker', mfa: ui && auth && options.mfa === 'yes', multirole: ui && auth && options.roleList.length > 1,
    cross: ui && options.browsers === 'cross', visual: ui && options.visual === 'yes', a11y: ui && options.a11y === 'yes',
  };
  const layers = ['shared'];
  if (flags.pw) layers.push('playwright/core');
  if (ui) layers.push('playwright/ui');
  if (ui && auth) layers.push('playwright/auth');
  if (flags.pw && api) layers.push('playwright/api');
  if (ui && api) layers.push('playwright/e2e');
  if (flags.visual) layers.push('playwright/visual');
  if (flags.a11y) layers.push('playwright/a11y');
  if (flags.jest) layers.push('jest/core');
  if (api) layers.push('api-common');
  if (flags.db) layers.push('db');
  if (flags.ci) layers.push(`ci/${options.ci}`);
  for (const layer of layers) if (!MANIFEST[layer]) fail(`Unknown layer ${layer}`);

  const roles = ui && auth ? options.roleList : [];
  const prefix = (role, index) => (index === 0 ? 'TEST_' : `TEST_${role.toUpperCase()}_`);
  const extra = (fn) => roles.flatMap((role, i) => fn(role, i, prefix(role, i)));
  const vars = {
    PROJECT_NAME: options.name,
    BASE_URL: options['base-url'],
    API_URL: options['api-url'],
    TEST_ID_ATTRIBUTE: options['test-id'],
    DB_URL_EXAMPLE: options.db === 'mysql' ? 'mysql://readonly:secret@localhost:3306/app' : 'postgres://readonly:secret@localhost:5432/app',
    ROLE_LIST: roles.map((role) => `\`${role}\``).join(', '),
    EXTRA_AUTH_ENV_SCHEMA: extra((role, i, p) => [
      ...(i > 0 ? [`${p}USERNAME: z.string().min(1, 'is required'),`, `${p}PASSWORD: z.string().min(1, 'is required'),`] : []),
      ...(flags.mfa ? [`${p}TOTP_SECRET: z.string().min(1, 'is required'),`] : []),
    ]).join('\n'),
    EXTRA_AUTH_ENV_EXAMPLE: extra((role, i, p) => [
      ...(i > 0 ? [`# Account for the "${role}" role`, `${p}USERNAME=`, `${p}PASSWORD=`] : []),
      ...(flags.mfa ? [`# Base32 TOTP secret of the ${role} account (the text behind the authenticator QR code)`, `${p}TOTP_SECRET=`] : []),
    ]).join('\n'),
    EXTRA_AUTH_CI_SECRETS: extra((role, i, p) => [...(i > 0 ? ['USERNAME', 'PASSWORD'] : []), ...(flags.mfa ? ['TOTP_SECRET'] : [])].map((n) => `${p}${n}: \${{ secrets.${p}${n} }}`)).join('\n'),
    EXTRA_AUTH_CI_NAMES: extra((role, i, p) => [...(i > 0 ? ['USERNAME', 'PASSWORD'] : []), ...(flags.mfa ? ['TOTP_SECRET'] : [])].map((n) => `, ${p}${n}`)).join(''),
  };
  vars.STACK_SUMMARY = `Test automation framework: ${[
    ui ? 'Playwright + TypeScript' : 'Jest + Axios + TypeScript',
    { ui: 'UI tests', 'ui-api': 'UI, API and hybrid E2E tests', api: 'API tests' }[options.type],
    roles.length ? `login for ${roles.join(', ')}${flags.mfa ? ' with TOTP MFA' : ''}` : null,
    flags.cross ? 'Chromium, Firefox, WebKit and mobile' : null,
    flags.visual ? 'visual regression' : null,
    flags.a11y ? 'accessibility scans' : null,
    flags.db ? `${options.db === 'postgres' ? 'PostgreSQL' : 'MySQL'} verification` : null,
    'ESLint + Prettier',
    flags.allure ? 'HTML, JUnit and Allure reports' : 'HTML and JUnit reports',
    flags.ci ? { github: 'GitHub Actions', gitlab: 'GitLab CI' }[options.ci] : null,
  ].filter(Boolean).join(', ')}.`;
  return { flags, layers, vars, roles, dir: resolve(options.dir) };
}

// --- template engine (same syntax as the templates: // @if a && !b, # @elif, <!-- @else -->, inline <!-- @if x -->..<!-- @endif -->)
const DIRECTIVE = /^\s*(?:\/\/|#|<!--)\s*@(if|elif|else|endif)\b\s*(.*?)\s*(?:-->)?\s*$/;
const INLINE_IF = /<!--\s*@if\s+(.*?)\s*-->(.*?)<!--\s*@endif\s*-->/g;
const evaluate = (expression, flags, file) =>
  expression.split('||').some((part) =>
    part.split('&&').every((term) => {
      const name = term.trim().replace(/^!\s*/, '');
      if (!(name in flags)) throw new Error(`${file}: unknown flag "${name}"`);
      return term.trim().startsWith('!') ? !flags[name] : flags[name];
    }),
  );

function render(text, flags, vars, file) {
  const out = [];
  const stack = [];
  text.split('\n').forEach((raw, index) => {
    const line = raw.replace(INLINE_IF, (_, expr, content) => (evaluate(expr, flags, file) ? content : ''));
    const match = line.match(DIRECTIVE);
    if (match) {
      const [, keyword, expression] = match;
      const top = stack.at(-1);
      if (keyword === 'if') {
        const result = evaluate(expression, flags, file);
        stack.push({ active: result, taken: result });
      } else if (!top) throw new Error(`${file}:${index + 1}: @${keyword} without @if`);
      else if (keyword === 'elif') {
        const result = !top.taken && evaluate(expression, flags, file);
        top.active = result;
        top.taken ||= result;
      } else if (keyword === 'else') {
        top.active = !top.taken;
        top.taken = true;
      } else stack.pop();
      return;
    }
    if (!stack.every((frame) => frame.active)) return;
    // A line holding only a placeholder takes the value's lines, indented like the placeholder (or disappears).
    const only = line.match(/^(\s*)\{\{([A-Z_]+)\}\}\s*$/);
    if (only && only[2] in vars) {
      if (vars[only[2]] !== '') out.push(...vars[only[2]].split('\n').map((value) => only[1] + value));
      return;
    }
    out.push(line.replace(/\{\{([A-Z_]+)\}\}/g, (all, key) => (key in vars ? vars[key] : all)));
  });
  if (stack.length > 0) throw new Error(`${file}: unclosed @if`);
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

const normalise = (text) => text.replace(/\r\n/g, '\n').replace(/\s+$/, '');
const hash = (text) => createHash('sha256').update(normalise(text)).digest('hex').slice(0, 8);
const outputPath = (path) => path.split('/').map((part) => (part.startsWith('dot-') ? `.${part.slice(4)}` : part)).join('/');

function rolesTs(plan) {
  const { roles, flags } = plan;
  const field = (p, name) => `env.${p}${name}`;
  return [
    "import { env } from './env';",
    '',
    "/** Test accounts by role (credentials from .env). Tests start as DEFAULT_ROLE; switch with test.use({ role: 'admin' }). */",
    'export const ROLES = {',
    ...roles.map((role, i) => {
      const p = i === 0 ? 'TEST_' : `TEST_${role.toUpperCase()}_`;
      return `  ${role}: { username: ${field(p, 'USERNAME')}, password: ${field(p, 'PASSWORD')}${flags.mfa ? `, totpSecret: ${field(p, 'TOTP_SECRET')}` : ''} },`;
    }),
    '} as const;',
    '',
    'export type Role = keyof typeof ROLES;',
    `export const DEFAULT_ROLE: Role = '${roles[0]}';`,
    '',
    "/** Where each role's browser session is saved (git-ignored). */",
    'export const storageStateFor = (role: Role): string => `.auth/${role}.json`;',
    '',
  ].join('\n');
}

function packageJson(plan, name) {
  const { flags } = plan;
  const s = {};
  if (flags.pw) {
    Object.assign(s, { test: 'playwright test', 'test:smoke': 'playwright test --grep @smoke' });
    if (flags.ui) {
      Object.assign(s, {
        'test:browser': 'playwright test --project=chromium',
        'test:headed': 'playwright test --project=chromium --headed',
        'test:debug': 'playwright test --project=chromium --debug',
        'test:watch': 'playwright test --ui',
        codegen: 'playwright codegen',
      });
    }
    if (flags.api) s['test:api'] = 'playwright test --project=api';
    if (flags.a11y) s['test:a11y'] = 'playwright test --project=chromium --grep @a11y';
    if (flags.visual) Object.assign(s, { 'test:visual': 'bash scripts/visual.sh', 'test:visual:update': 'bash scripts/visual.sh --update' });
    s.report = 'playwright show-report';
  } else Object.assign(s, { test: 'jest', 'test:smoke': 'jest -t @smoke' });
  s['test:stability'] = 'bash scripts/verify.sh --stability-only --repeat 5';
  Object.assign(s, {
    typecheck: 'tsc --noEmit', lint: 'eslint .', 'lint:fix': 'eslint . --fix', format: 'prettier --write .', 'format:check': 'prettier --check .',
    audit: 'node scripts/audit.mjs', check: 'npm run format:check && npm run lint && npm run typecheck && npm run audit', verify: 'bash scripts/verify.sh',
    triage: 'node scripts/triage.mjs', trace: 'node scripts/trace-matrix.mjs',
  });
  if (flags.api) Object.assign(s, { 'gen:api': 'node scripts/openapi-gen.mjs', 'api:coverage': 'node scripts/openapi-gen.mjs --coverage' });
  if (flags.allure) s['allure:report'] = 'allure generate ./allure-results -o allure-report && allure open allure-report';

  const deps = ['typescript', '@types/node', 'eslint', '@eslint/js', 'typescript-eslint', 'eslint-config-prettier', 'prettier', 'dotenv', 'zod', '@faker-js/faker'];
  if (flags.pw) deps.push('@playwright/test', 'eslint-plugin-playwright');
  if (flags.ui) deps.push('@axe-core/playwright');
  if (flags.jest) deps.push('jest', '@jest/globals', '@swc/core', '@swc/jest', 'axios', 'eslint-plugin-jest', 'jest-junit', 'jest-html-reporters');
  if (flags.api) deps.push('yaml');
  if (flags.postgres) deps.push('pg', '@types/pg');
  if (flags.mysql) deps.push('mysql2');
  if (flags.allure) deps.push(flags.pw ? 'allure-playwright' : 'allure-jest', 'allure');
  const pkg = { name, version: '1.0.0', private: true, description: plan.vars.STACK_SUMMARY, engines: { node: '>=20' }, scripts: s };
  return { pkg, deps };
}

// --- commands -----------------------------------------------------------------------------------
const { command, options } = parse(process.argv.slice(2));
const plan = buildPlan(options);
const { deps } = packageJson(plan, options.name);
const needed = plan.layers.flatMap((layer) => Object.keys(MANIFEST[layer]).map((file) => ({ layer, file, hash: MANIFEST[layer][file] })));
const stageDir = join(plan.dir, STAGING);
const flagText = Object.entries(options).filter(([k]) => k in DEFAULTS || k === 'type' || k === 'name').filter(([k]) => k !== 'dir' && k !== 'roleList').map(([k, v]) => `--${k} ${v}`).join(' ');

if (command === 'plan') {
  console.info(`${plan.vars.STACK_SUMMARY}\n\nLayers: ${plan.layers.join(', ')}\n`);
  console.info(`Stage these ${needed.length} files: copy each VERBATIM from the skill's templates/<layer>/<file> to`);
  console.info(`${relative(process.cwd(), stageDir) || STAGING}/<layer>/<file> (same relative path):\n`);
  needed.forEach(({ layer, file }) => console.info(`  ${layer}/${file}`));
  console.info(`\nThen: node render.mjs build --dir ${relative(process.cwd(), plan.dir) || '.'} ${flagText}`);
  console.info(`\ndevDependencies (installed after build): ${deps.join(' ')}`);
  process.exit(0);
}

// build: 1. verify staging
const problems = [];
for (const { layer, file, hash: expected } of needed) {
  const path = join(stageDir, layer, file);
  if (!existsSync(path)) problems.push(`missing   ${layer}/${file}`);
  else if (hash(readFileSync(path, 'utf8')) !== expected) problems.push(`differs   ${layer}/${file} (copy it again, exactly as in the skill)`);
}
if (problems.length > 0) fail(`Staged templates are incomplete or changed (${problems.length}):\n  ${problems.join('\n  ')}`);

// 2. target folder
const existing = existsSync(plan.dir) ? readdirSync(plan.dir).filter((entry) => ![STAGING, '.git', '.DS_Store'].includes(entry)) : [];
if (existing.length > 0 && !options.force) fail(`${plan.dir} already has files (${existing.slice(0, 5).join(', ')}). Use an empty folder or --force.`);

// 3. render
const files = new Map();
for (const { layer, file } of needed) {
  const content = render(readFileSync(join(stageDir, layer, file), 'utf8'), plan.flags, plan.vars, `${layer}/${file}`);
  if (content.trim() === '') continue; // file belongs to other configurations
  const rel = outputPath(file);
  if (files.has(rel)) fail(`Two layers write ${rel}`);
  files.set(rel, content.endsWith('\n') ? content : `${content}\n`);
}
if (plan.roles.length > 0) files.set('src/config/roles.ts', rolesTs(plan));
files.set('package.json', `${JSON.stringify(packageJson(plan, options.name).pkg, null, 2)}\n`);

const leftovers = [...files].filter(([, text]) => (/^\s*(\/\/|#|<!--)\s*@(if|elif|else|endif)\b/m.test(text) || /\{\{[A-Z_]+\}\}/.test(text)));
if (leftovers.length > 0) fail(`Unrendered directives or placeholders in: ${leftovers.map(([rel]) => rel).join(', ')}`);

for (const [rel, content] of files) {
  const target = join(plan.dir, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
  if (rel.endsWith('.sh')) chmodSync(target, 0o755);
}
if (!existsSync(join(plan.dir, '.env')) && files.has('.env.example')) writeFileSync(join(plan.dir, '.env'), files.get('.env.example'));
if (!options['keep-staging']) rmSync(stageDir, { recursive: true, force: true });

const todos = [...files].filter(([rel]) => /^(src|tests)\//.test(rel)).reduce((n, [, text]) => n + (text.match(/TODO\(adapt\)/g) ?? []).length, 0);
const browsers = plan.flags.cross ? 'chromium firefox webkit' : 'chromium';
console.info(`✔ Rendered ${files.size} files into ${plan.dir}\n  ${plan.vars.STACK_SUMMARY}\n`);
console.info('Next, from the project folder:');
console.info(`  1. npm install --save-dev --no-fund --no-audit ${deps.join(' ')}`);
if (plan.flags.ui) console.info(`  2. npx playwright install ${browsers}`);
console.info(`  ${plan.flags.ui ? 3 : 2}. npx prettier --write . --log-level warn && npm run check   (must pass)`);
console.info(`  Then fill .env and resolve the ${todos} TODO(adapt) markers (grep -rn "TODO(adapt)" src tests).`);
if (plan.flags.visual && plan.flags.gitlab) console.info('  GitLab: set the visual job image to the installed Playwright version.');
if (plan.roles.length > 1 || plan.flags.mfa) console.info(`  Role logins${plan.flags.mfa ? ' + TOTP secrets' : ''}: .env and CI secrets.`);
