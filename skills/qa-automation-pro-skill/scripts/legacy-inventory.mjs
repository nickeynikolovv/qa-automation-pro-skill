#!/usr/bin/env node
/**
 * Legacy suite inventory, the first step of a migration to Playwright. Self-contained, read-only, no network.
 *
 *   node legacy-inventory.mjs <legacy-suite-dir> [--out MIGRATION_INVENTORY.md]
 *
 * Detects Cypress, WebdriverIO, Selenium (JS/TS, Java, Python, C#), Protractor, TestCafe, Puppeteer and
 * Playwright files; counts tests and the patterns that make a migration hard (sleeps, XPath, skipped tests,
 * custom commands, network stubs); groups everything by folder and proposes a migration order.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';

const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const out = outAt === -1 ? null : args.splice(outAt, 2)[1];
const source = args[0] ?? '.';
const root = resolve(source);
if (!existsSync(root)) {
  console.error(`Not found: ${root}`);
  process.exit(2);
}

const CODE = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.java', '.py', '.cs', '.feature']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'target', 'build', 'dist', '__pycache__', '.venv', 'venv', 'bin', 'obj', 'vendor', 'assets', 'public', 'static', 'coverage']);
/** Test code by name or location; app code (and minified bundles) is not part of a test migration. */
const TEST_FILE = /(\.(cy|spec|test|e2e)\.[cm]?[jt]sx?$|Tests?\.(java|cs)$|(^|[\\/])test_[^\\/]*\.py$|_test\.py$|\.feature$)|(^|[\\/])(tests?|e2e|cypress|specs?|integration|support|pages|page-?objects)[\\/]/i;

const FRAMEWORKS = [
  ['Cypress', /\bcy\.\w+\(|Cypress\.Commands/],
  ['WebdriverIO', /\bbrowser\.(url|pause|\$)|\$\(['"`][^)]*\)\.(click|setValue)|@wdio\//],
  ['Protractor', /\belement\(by\.|\bbrowser\.get\(|protractor/],
  ['TestCafe', /\bfixture\s*`|from ['"]testcafe['"]|\bt\.click\(/],
  ['Puppeteer', /require\(['"]puppeteer['"]\)|from ['"]puppeteer['"]/],
  ['Playwright', /@playwright\/test|page\.getBy\w+\(/],
  ['Selenium (Java)', /org\.openqa\.selenium/],
  ['Selenium (Python)', /from selenium|import selenium|webdriver\.(Chrome|Firefox)\(/],
  ['Selenium (C#)', /using OpenQA\.Selenium/],
  ['Selenium (JS/TS)', /selenium-webdriver|driver\.findElement\(/, /\.[cm]?[jt]sx?$/],
  ['Cucumber / Gherkin', /^\s*(Feature|Scenario|Given|When|Then):?\s/m],
];

// [key, label, pattern, why it matters]
const SIGNALS = [
  ['tests', 'Tests', /\b(it|test|specify)(\.only|\.skip)?\s*\(\s*['"`]|@Test\b|^\s*def test_|\[Test(Case)?\]|^\s*Scenario( Outline)?:/gm, ''],
  ['sleeps', 'Hard waits', /\bcy\.wait\(\s*\d|Thread\.sleep\(|time\.sleep\(|driver\.sleep\(|browser\.pause\(|\.wait\(\s*\d{3,}|setTimeout\(|Task\.Delay\(|\bt\.wait\(/g,
    'Drop them: Playwright auto-waits; replace each with a web-first assertion on the state it waited for.'],
  ['explicitWaits', 'Explicit waits', /WebDriverWait|ExpectedConditions|until\.\w+\(|waitUntil\(|waitForDisplayed|waitForExist|presenceOfElement/g,
    'Usually become a single `await expect(locator).toBeVisible()` or similar.'],
  ['xpath', 'XPath locators', /['"`]\(?\/\/[a-zA-Z*@]|xpath=/g,
    'Re-locate by role / label / test id while migrating; never port XPath 1:1.'],
  ['cssIds', 'CSS / id locators', /By\.(id|cssSelector|className|name)\(|By\.(ID|CSS_SELECTOR|CLASS_NAME)|cy\.get\(\s*['"`][#.[]/g,
    'Prefer user-facing locators; keep test ids when the app has them.'],
  ['skipped', 'Skipped / disabled tests', /\b(it|test|describe)\.skip\(|\bx(it|describe)\(|@Disabled|@Ignore|enabled\s*=\s*false|@pytest\.mark\.skip|\[Ignore\]/g,
    'Decide per test: fix, delete, or keep out of scope. Do not migrate dead tests silently.'],
  ['customCommands', 'Custom commands / keywords', /Cypress\.Commands\.(add|overwrite)\(|browser\.addCommand\(/g,
    'Become fixtures or page-object methods.'],
  ['network', 'Network stubs / waits', /cy\.(intercept|route|server)\(|\.mock\(|nock\(|page\.route\(/g,
    'Map to page.route / waitForResponse; keep only stubs for things you do not own.'],
  ['sessions', 'Login helpers / sessions', /cy\.session\(|cy\.login\(|login\(|signIn\(|storageState/g,
    'Become one setup project per role (storageState) or a per-worker session fixture.'],
  ['pageObjects', 'Page objects', /class\s+\w*Page\b|PageFactory|@FindBy/g, 'Port as page objects with locators + actions only, no assertions.'],
  ['dataDriven', 'Data-driven tests', /@DataProvider|@ParameterizedTest|@pytest\.mark\.parametrize|\b(describe|it|test)\.each\(|Scenario Outline|Examples:/g,
    'Become a loop over a data array generating one test per case.'],
  ['iframes', 'Frames / windows / tabs', /switchTo\(\)|switch_to\.|cy\.origin\(|frameLocator|getWindowHandles|window_handles/g,
    'Use frameLocator() and context.waitForEvent("page"); cross-origin works natively.'],
  ['retries', 'Retry configuration', /\bretries\s*[:=]|@RetryingTest|retryAnalyzer|--reruns|pytest\.mark\.flaky|@flaky\b/g, 'Retries hide flakiness: start with 0 locally and fix the causes.'],
];

const files = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry) || entry.startsWith('.')) continue;
    const full = join(dir, entry);
    const stats = statSync(full);
    if (stats.isDirectory()) walk(full);
    else if (CODE.has(extname(entry)) && !entry.endsWith('.min.js') && stats.size < 2_000_000 && TEST_FILE.test(relative(root, full))) files.push(full);
  }
};
statSync(root).isDirectory() ? walk(root) : files.push(root);

const frameworkCounts = new Map();
const totals = Object.fromEntries(SIGNALS.map(([key]) => [key, 0]));
const areas = new Map();
const hotspots = [];

for (const file of files) {
  // Import lines would count every WebDriverWait / By twice: count usages only.
  const raw = readFileSync(file, 'utf8');
  const code = raw.replace(/^\s*(import|from|using|package)\b.*$/gm, '');
  const rel = relative(root, file) || file;
  // Frameworks are recognised by their imports (raw source); patterns are counted on usages only.
  const frameworks = FRAMEWORKS.filter(([, pattern, ext]) => pattern.test(raw) && (!ext || ext.test(file))).map(([name]) => name);
  frameworks.forEach((name) => frameworkCounts.set(name, (frameworkCounts.get(name) ?? 0) + 1));
  const counts = Object.fromEntries(SIGNALS.map(([key, , pattern]) => [key, (code.match(pattern) ?? []).length]));
  if (frameworks.length === 0 && counts.tests === 0) continue;
  Object.entries(counts).forEach(([key, value]) => (totals[key] += value));
  const area = rel.includes('/') ? rel.split('/').slice(0, -1).join('/') : '.';
  const entry = areas.get(area) ?? { files: 0, tests: 0, sleeps: 0, xpath: 0, customCommands: 0, network: 0, skipped: 0 };
  if (counts.tests > 0) entry.files++;
  for (const key of ['tests', 'sleeps', 'xpath', 'customCommands', 'network', 'skipped']) entry[key] += counts[key];
  areas.set(area, entry);
  const risk = counts.sleeps * 3 + counts.xpath * 2 + counts.iframes * 2 + counts.network + counts.explicitWaits;
  if (risk > 0) hotspots.push({ rel, risk, ...counts });
}

// Migration order: areas with tests, lowest risk per test first (quick wins build the base: fixtures, pages).
const ranked = [...areas.entries()]
  .filter(([, a]) => a.tests > 0)
  .map(([name, a]) => ({ name, ...a, risk: (a.sleeps * 3 + a.xpath * 2 + a.customCommands * 2 + a.network) / a.tests }))
  .sort((a, b) => a.risk - b.risk || a.tests - b.tests);
const size = (tests) => (tests <= 10 ? 'S' : tests <= 40 ? 'M' : 'L');

const lines = [
  '# Migration inventory',
  '',
  `Source: \`${source}\` · Files scanned: ${files.length} · Test files: ${[...areas.values()].reduce((n, a) => n + a.files, 0)} · Tests: ${totals.tests}`,
  '',
  `**Frameworks detected:** ${[...frameworkCounts.entries()].sort((a, b) => b[1] - a[1]).map(([name, n]) => `${name} (${n} files)`).join(', ') || 'none recognised'}`,
  '',
  '## What has to change',
  '',
  '| Pattern | Count | How it migrates |',
  '|---|---|---|',
  ...SIGNALS.filter(([key]) => key !== 'tests' && totals[key] > 0).map(([key, label, , why]) => `| ${label} | ${totals[key]} | ${why} |`),
  '',
  '## Suggested migration order',
  '',
  'Lowest risk per test first: early areas establish fixtures, page objects and login; risky areas come last.',
  '',
  '| # | Area | Tests | Size | Hard waits | XPath | Custom cmds | Stubs | Skipped |',
  '|---|---|---|---|---|---|---|---|---|',
  ...ranked.map((a, i) => `| ${i + 1} | \`${a.name}\` | ${a.tests} | ${size(a.tests)} | ${a.sleeps} | ${a.xpath} | ${a.customCommands} | ${a.network} | ${a.skipped} |`),
];
if (hotspots.length) {
  lines.push('', '## Hotspots (most migration risk)', '', '| File | Hard waits | XPath | Explicit waits | Frames | Stubs |', '|---|---|---|---|---|---|');
  hotspots.sort((a, b) => b.risk - a.risk).slice(0, 10).forEach((h) => lines.push(`| \`${h.rel}\` | ${h.sleeps} | ${h.xpath} | ${h.explicitWaits} | ${h.iframes} | ${h.network} |`));
}
lines.push(
  '',
  '## Parity plan',
  '',
  '1. Pilot: migrate area #1 completely, with the shared fixtures, page objects and login it needs.',
  '2. For every migrated test keep the same name and requirement tags, so old and new results can be compared.',
  '3. Run old and new suites side by side for at least 5 runs: same verdicts, no flakes, then retire the old tests.',
  '4. Track progress in MIGRATION_REPORT.md: migrated / dropped (with reason) / remaining, per area.',
);

if (out) writeFileSync(out, `${lines.join('\n')}\n`);
console.info(lines.join('\n'));
console.info(out ? `\nWritten to ${out}` : '\nNot saved: add --out <file> to keep it.');
