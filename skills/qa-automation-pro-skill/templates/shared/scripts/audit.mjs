#!/usr/bin/env node
/**
 * Static anti-pattern audit for Playwright and Jest/Axios test code.
 *
 * Catches what linters miss or what AI-generated tests commonly get wrong: hard waits, forced
 * clicks, XPath, non-retrying assertions, assertions in page objects, unparameterised SQL,
 * hard-coded secrets, tests without assertions, leftover TODO(adapt) markers...
 *
 * Usage:
 *   node audit.mjs [paths...] [--root <dir>] [--json] [--strict]
 *   paths default to: src tests (relative to --root, default: current directory)
 *   --strict   warnings also fail (exit 1)
 *   --json     machine-readable output
 *
 * Suppress a finding on one line with a reason:  // audit-ignore: <why>
 * Exit codes: 0 = clean (or warnings only), 1 = errors (or warnings with --strict), 2 = usage error.
 * Requires Node.js 20+. No dependencies.
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const rootIndex = args.indexOf('--root');
const root = resolve(rootIndex >= 0 ? args[rootIndex + 1] ?? '.' : '.');
const paths = args.filter((arg, i) => !arg.startsWith('--') && args[i - 1] !== '--root');
const targets = (paths.length > 0 ? paths : ['src', 'tests']).map((p) => resolve(root, p));
const strict = flag('--strict');
const asJson = flag('--json');

const SKIP_DIRS = new Set(['node_modules', 'test-results', 'playwright-report', 'blob-report', 'reports', 'allure-results', 'allure-report', 'coverage', '.auth', '.git', '.claude']);
const EXTENSIONS = /\.(ts|tsx|js|mjs|cjs)$/;

const isTest = (file) => /\.(spec|test|setup)\.[cm]?[jt]sx?$/.test(file);
const isPageObject = (file) => /[\\/](pages|components|page-objects)[\\/]/.test(file);
const isSource = () => true;

/** @type {{ id: string, severity: 'error' | 'warn' | 'info', applies: (file: string) => boolean, pattern: RegExp, message: string }[]} */
const RULES = [
  // ---- Waiting and synchronisation ----
  {
    id: 'hard-wait',
    severity: 'error',
    applies: isSource,
    pattern: /\bwaitForTimeout\s*\(|\bsetTimeout\s*\(|\bsleep\s*\(|\bdelay\s*\(\s*\d/,
    message: 'Fixed wait. Use web-first assertions, expect.poll / toPass, or wait for a specific event.',
  },
  {
    id: 'wait-for-selector',
    severity: 'warn',
    applies: isSource,
    pattern: /\bwaitForSelector\s*\(|\bwaitForNavigation\s*\(/,
    message: 'Legacy wait. Use await expect(locator).toBeVisible() or await expect(page).toHaveURL(...).',
  },
  {
    id: 'networkidle',
    severity: 'warn',
    applies: isSource,
    pattern: /networkidle/,
    message: "'networkidle' is discouraged and flaky. Wait for the element or response that matters.",
  },
  {
    id: 'force-action',
    severity: 'error',
    applies: isSource,
    pattern: /\bforce\s*:\s*true/,
    message: 'force: true skips actionability checks and hides real bugs (overlays, disabled buttons).',
  },
  {
    id: 'non-retrying-assertion',
    severity: 'error',
    applies: isSource,
    pattern:
      /expect\(\s*await\s+[^;]*?\.(isVisible|isHidden|isEnabled|isDisabled|isChecked|isEditable|textContent|innerText|innerHTML|inputValue|getAttribute|count)\s*\(/,
    message: 'Snapshot assertion does not retry. Use web-first: toBeVisible, toHaveText, toHaveValue, toHaveCount...',
  },
  // ---- Locators ----
  {
    id: 'xpath',
    severity: 'error',
    applies: isSource,
    pattern: /\(\s*['"`](xpath=|\.?\/\/[a-z*]|\(\/\/)/i,
    message: 'XPath selector. Use getByRole / getByLabel / getByText / getByTestId.',
  },
  {
    id: 'selector-string-action',
    severity: 'warn',
    applies: isSource,
    pattern: /\bpage\.(click|dblclick|fill|type|press|check|uncheck|hover|selectOption|setInputFiles|textContent|innerText|getAttribute)\(\s*['"`]/,
    message: 'Action on a raw selector string. Use a locator: page.getByRole(...).click().',
  },
  {
    id: 'element-handle',
    severity: 'error',
    applies: isSource,
    pattern: /\bpage\.\$\$?\(|\.\$eval\(|\.\$\$eval\(|\bElementHandle\b/,
    message: 'ElementHandle API is discouraged. Use locators.',
  },
  {
    id: 'brittle-css',
    severity: 'warn',
    applies: isSource,
    pattern: /:nth-(child|of-type)\(|locator\(\s*['"`][^'"`]*\s>\s[^'"`]*\s>\s|locator\(\s*['"`][^'"`]*\.(css|sc|jsx|emotion)-[a-z0-9]{4,}/i,
    message: 'Brittle CSS (position, deep chains, generated class). Prefer role/label/test-id locators.',
  },
  {
    id: 'positional-locator',
    severity: 'warn',
    applies: isSource,
    pattern: /\.(first|last)\(\)|\.nth\(\s*\d+\s*\)/,
    message: 'Positional locator. Make the locator unique (filter by text/has/role name) unless order is what is tested.',
  },
  // ---- Test hygiene ----
  {
    id: 'focused-test',
    severity: 'error',
    applies: isSource,
    pattern: /\b(test|it|describe)\.only\s*\(|\bf(it|describe)\s*\(/,
    message: 'Focused test (.only) left in the code: CI would run only this.',
  },
  {
    id: 'skipped-test',
    severity: 'warn',
    applies: isSource,
    pattern: /\b(test|it|describe)\.(skip|fixme)\s*\(|\bx(it|describe)\s*\(/,
    message: 'Skipped test. Make sure it has a reason and a ticket, or remove it.',
  },
  {
    id: 'page-pause',
    severity: 'error',
    applies: isSource,
    pattern: /\bpage\.pause\s*\(/,
    message: 'page.pause() left in the code: it hangs CI.',
  },
  {
    id: 'serial-mode',
    severity: 'warn',
    applies: isSource,
    pattern: /mode\s*:\s*['"]serial['"]/,
    message: 'Serial mode makes tests depend on each other. Prefer independent tests with their own setup.',
  },
  {
    id: 'assertion-in-page-object',
    severity: 'warn',
    applies: isPageObject,
    pattern: /\bexpect\s*\(/,
    message: 'Assertion inside a page object. Keep assertions in tests; page objects expose locators and actions.',
  },
  {
    id: 'console-log',
    severity: 'warn',
    applies: isTest,
    pattern: /\bconsole\.log\s*\(/,
    message: 'console.log in a test. Use test.step / annotations / attachments, or remove it.',
  },
  {
    id: 'hard-coded-url',
    severity: 'warn',
    applies: isTest,
    pattern: /['"`]https?:\/\/(?!localhost|127\.0\.0\.1|example\.(com|org|test))[^'"`\s]+['"`]/,
    message: 'Hard-coded URL in a test. Use baseURL / API_URL from config so the suite runs on any environment.',
  },
  // ---- TypeScript ----
  {
    id: 'any-type',
    severity: 'error',
    applies: isSource,
    pattern: /:\s*any\b|\bas\s+any\b|<any>/,
    message: 'any disables type checking. Use a real type, unknown, or a zod schema.',
  },
  {
    id: 'ts-ignore',
    severity: 'warn',
    applies: isSource,
    pattern: /@ts-ignore|@ts-nocheck/,
    message: 'Type error silenced. Fix the type, or use @ts-expect-error with a reason.',
  },
  // ---- Security and data ----
  {
    id: 'secret-in-report',
    severity: 'error',
    applies: isSource,
    pattern: /\.(fill|pressSequentially|type)\(\s*[^)]*(password|passwd|secret)\b/i,
    message: 'fill() writes the value into the report. Use fillSecret() from BasePage for passwords.',
  },
  {
    id: 'hard-coded-secret',
    severity: 'warn',
    applies: isSource,
    pattern: /\b(password|passwd|secret|api[_-]?key|token|bearer)\b\s*[:=]\s*['"`](?!\s*['"`])[^'"`\s]{6,}['"`]/i,
    message: 'Possible hard-coded secret. Load credentials from env (src/config/env.ts) and CI secrets.',
  },
  {
    id: 'sql-injection',
    severity: 'error',
    applies: isSource,
    // Uppercase SQL keywords (case-sensitive on purpose: avoids matching .delete() / .update() calls).
    pattern:
      /\b(query|execute)\s*\(\s*`[^`]*\$\{|`[^`]*\b(SELECT\s[^`]*\sFROM|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b[^`]*\$\{|['"](SELECT|INSERT|UPDATE|DELETE)\b[^'"]*['"]\s*\+/,
    message: 'SQL built from strings. Use parameters ($1 / ?) and keep SQL in src/db/queries.',
  },
  {
    id: 'db-write-in-test',
    severity: 'warn',
    applies: isTest,
    pattern: /['"`]\s*(INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|DROP\s+|TRUNCATE\s+)/i,
    message: 'Test writes to the database directly. Create state through the API/UI; use the DB to verify.',
  },
  // ---- Leftovers ----
  {
    id: 'todo-adapt',
    severity: 'info',
    applies: isSource,
    pattern: /TODO\(adapt\)/,
    message: 'Scaffold placeholder not yet adapted to the real application.',
  },
];

function listFiles(target) {
  if (!existsSync(target)) return [];
  if (statSync(target).isFile()) return EXTENSIONS.test(target) ? [target] : [];
  return readdirSync(target).flatMap((entry) => (SKIP_DIRS.has(entry) ? [] : listFiles(join(target, entry))));
}

/** Finds tests whose body contains no assertion (heuristic, per test block). */
function findTestsWithoutAssertions(file, lines) {
  if (!isTest(file)) return [];
  const starts = [];
  const startPattern = /^\s*(?:test|it|setup)(?:\.(?:only|fail|slow))?\s*\(\s*['"`]|^\s*(?:test|it)\.each\b/;
  lines.forEach((line, index) => {
    if (startPattern.test(line)) starts.push(index);
  });
  // test.step(...) is part of a test, so it does not end the block.
  const blockEnd =
    /^\s*(?:test|it|setup)(?:\.(?:only|skip|fixme|fail|slow|each))?\s*\(|^\s*(?:test\.)?describe\b|^\s*(?:test\.)?(?:beforeEach|afterEach|beforeAll|afterAll)\s*\(/;
  const findings = [];
  for (const start of starts) {
    let end = lines.length;
    for (let i = start + 1; i < lines.length; i++) {
      if (blockEnd.test(lines[i])) {
        end = i;
        break;
      }
    }
    const body = lines.slice(start, end).join('\n');
    const hasAssertion = /\bexpect\b\s*(\.\s*(soft|poll)\s*)?\(|\bassert\w*\s*\(|\bverify\w*\s*\(|\bexpect\w+\s*\(|\.toPass\(/.test(body);
    if (!hasAssertion && !/audit-ignore/.test(lines[start])) {
      findings.push({
        rule: 'test-without-assertion',
        severity: 'warn',
        line: start + 1,
        code: lines[start].trim(),
        message: 'No assertion found in this test. A test without expect() passes even if the feature is broken.',
      });
    }
  }
  return findings;
}

const findings = [];
const files = targets.flatMap(listFiles);
const selfPath = realpathSync(fileURLToPath(import.meta.url));

for (const file of files) {
  if (realpathSync(resolve(file)) === selfPath) continue;
  if (/(^|[\\/])(eslint|prettier|jest|playwright|vitest)\.config\.[cm]?[jt]s$/.test(file) && !/playwright\.config/.test(file)) continue;
  const rel = relative(root, file);
  const lines = readFileSync(file, 'utf8').split('\n');
  let inBlockComment = false;
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('/*')) inBlockComment = true;
    const isComment = inBlockComment || trimmed.startsWith('//') || trimmed.startsWith('*');
    if (trimmed.includes('*/')) inBlockComment = false;
    if (/audit-ignore/.test(line)) return;
    for (const rule of RULES) {
      // Only the TODO marker rule looks inside comments; code rules ignore commented-out code.
      if (isComment && rule.id !== 'todo-adapt') continue;
      if (!rule.applies(rel)) continue;
      if (rule.pattern.test(line)) {
        findings.push({ file: rel, line: index + 1, rule: rule.id, severity: rule.severity, message: rule.message, code: trimmed });
      }
    }
  });
  for (const finding of findTestsWithoutAssertions(rel, lines)) findings.push({ file: rel, ...finding });
}

const counts = { error: 0, warn: 0, info: 0 };
findings.forEach((f) => counts[f.severity]++);
const failed = counts.error > 0 || (strict && counts.warn > 0);

if (asJson) {
  console.info(JSON.stringify({ root, filesScanned: files.length, counts, failed, findings }, null, 2));
} else {
  const tty = process.stdout.isTTY;
  const paint = (code, text) => (tty ? `\x1b[${code}m${text}\x1b[0m` : text);
  const label = { error: paint('31;1', 'ERROR'), warn: paint('33;1', 'WARN '), info: paint('36', 'INFO ') };
  const order = { error: 0, warn: 1, info: 2 };
  findings
    .sort((a, b) => order[a.severity] - order[b.severity] || a.file.localeCompare(b.file) || a.line - b.line)
    .forEach((f) => {
      console.info(`${label[f.severity]} ${paint('1', f.rule)}  ${f.file}:${f.line}`);
      console.info(`       ${f.message}`);
      console.info(paint('2', `       > ${f.code.slice(0, 140)}`));
    });
  if (files.length === 0) {
    console.info(`No source files found under: ${targets.map((t) => relative(root, t) || '.').join(', ')}`);
  }
  console.info(
    `\nAudit: ${files.length} files, ${counts.error} error(s), ${counts.warn} warning(s), ${counts.info} info.` +
      (failed ? paint('31;1', ' FAILED') : paint('32;1', ' PASSED')) +
      (strict ? ' (strict)' : ''),
  );
}

process.exit(failed ? 1 : 0);
