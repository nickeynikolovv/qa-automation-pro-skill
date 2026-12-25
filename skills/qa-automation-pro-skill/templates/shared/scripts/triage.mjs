#!/usr/bin/env node
/**
 * Failure triage: groups failed tests by likely root cause and finds flaky tests, so a red CI run
 * becomes a short list of problems instead of a wall of stack traces.
 *
 *   node scripts/triage.mjs [files...] [--out reports/triage.md] [--summary]
 *
 * Inputs (default: reports/junit.xml and reports/results.json if present):
 *   - JUnit XML from Playwright or jest-junit
 *   - Playwright JSON report (knows about retries, so it detects tests that passed only on retry)
 * Several files = several runs: a test that fails in some runs and passes in others is flaky.
 * --summary prints the Markdown only (for $GITHUB_STEP_SUMMARY). Exit code: 0 (report only).
 * No dependencies, no network.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

const CATEGORIES = [
  ['config', 'Configuration', /Invalid environment configuration|Cannot navigate to invalid URL|baseURL/i,
    'Fix .env or the CI variables; run from the project root.'],
  ['network', 'Environment / network', /net::ERR_|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|socket hang up|getaddrinfo|ETIMEDOUT/i,
    'The app or a dependency was unreachable. Check the environment before touching tests.'],
  ['server', 'Server error (5xx)', /\b5\d\d\b[^\n]*(Internal Server Error|Bad Gateway|Service Unavailable|Gateway Timeout)|status(?:Code)?\D{0,12}5\d\d\b|to return 2\d\d, got 5\d\d/i,
    'Backend failure: report it as an app bug with the request id from the trace.'],
  ['auth', 'Authentication / session', /\b401\b|\b403\b|Unauthorized|Forbidden|did not reach the signed-in state|session expired|toHaveURL[^\n]*login/i,
    'Expired or wrong session: check credentials, session length (setup warnings) and role.'],
  ['page-error', 'JavaScript error in the app', /uncaught exceptions in the page/i,
    'The page threw: an app bug unless it comes from a third-party script (ignoredPageErrors).'],
  ['visual', 'Visual difference', /Screenshot comparison failed|toHaveScreenshot|pixels? \(ratio[^)]*\) (are|is) different/i,
    'Open the diff image. Intended change: npm run test:visual:update; otherwise a UI regression.'],
  ['contract', 'API contract', /Schema validation failed|ZodError|toMatchSchema|does not match the schema/i,
    'The response shape changed: confirm with the API owners, then update the schema or report it.'],
  ['strict', 'Ambiguous locator', /strict mode violation/i,
    'The locator matches several elements: scope it to a region or filter it, never use .first() blindly.'],
  ['closed', 'Test lifecycle', /Target page, context or browser has been closed|Test ended|has been closed/i,
    'Usually a missing await or an action after the test finished. Lint with no-floating-promises.'],
  ['mismatch', 'Unexpected value or page', /Expected[^\n]*:[\s\S]*Received[^\n]*:/,
    'The app showed something else: decide app bug vs outdated expectation from the trace, never weaken it.'],
  ['locator', 'Element not found / not actionable', /waiting for (locator|getBy)|locator\.\w+: Timeout|element is not (visible|enabled|stable)|intercepts pointer events/i,
    'Compare the locator with the trace DOM snapshot: changed UI, wrong page, or a missing wait for state.'],
  ['test-timeout', 'Test timeout', /Test timeout of \d+ms exceeded|Exceeded timeout of \d+ ms/i,
    'Look at the step that hung in the trace; slow app or a wait for something that never happens.'],
  ['assertion', 'Assertion mismatch', /expect\(|Expected[:\s]|Received[:\s]|toBe|toEqual|toHave/i,
    'The app behaved differently: decide app bug vs outdated expectation from the trace, never weaken it.'],
];

const args = process.argv.slice(2);
let out = 'reports/triage.md';
let summaryOnly = false;
const inputs = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out') out = args[++i];
  else if (args[i] === '--summary') summaryOnly = true;
  else if (args[i] === '--help') {
    console.info('Usage: node scripts/triage.mjs [junit.xml|results.json ...] [--out file] [--summary]');
    process.exit(0);
  } else inputs.push(args[i]);
}
const missing = inputs.filter((file) => !existsSync(file));
if (missing.length > 0) console.error(`Skipping missing result file(s): ${missing.join(', ')}`);
inputs.splice(0, inputs.length, ...inputs.filter((file) => existsSync(file)));
if (inputs.length === 0 && missing.length === 0) inputs.push(...['reports/junit.xml', 'reports/results.json'].filter((file) => existsSync(file)));
if (inputs.length === 0) {
  console.error('No test results in reports/. Run `npm test` first, or pass JUnit XML / Playwright JSON files.');
  process.exit(2);
}

const decode = (text) =>
  text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&');
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
const stripAnsi = (text) => text.replace(ANSI, '');
const attr = (tag, name) => decode(tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? '');

/** @returns {{ id: string, title: string, file: string, status: string, retried: boolean, message: string, seconds: number }[]} */
function readJunit(text) {
  const results = [];
  for (const match of text.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const [, attrs, , body = ''] = match;
    const title = attr(attrs, 'name');
    const file = attr(attrs, 'file') || attr(attrs, 'classname');
    const failure = body.match(/<(failure|error)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/);
    const status = failure ? 'failed' : /<skipped\b/.test(body) ? 'skipped' : 'passed';
    const message = failure ? stripAnsi(decode(`${attr(failure[2], 'message')}\n${failure[3] ?? ''}`)).trim() : '';
    results.push({ id: `${file} › ${title}`, title, file, status, retried: false, message, seconds: Number(attr(attrs, 'time')) || 0 });
  }
  return results;
}

function readPlaywrightJson(text) {
  const results = [];
  const walk = (suite, path) => {
    for (const child of suite.suites ?? []) walk(child, child.title ? [...path, child.title] : path);
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        const attempts = test.results ?? [];
        const last = attempts.at(-1);
        const failed = attempts.find((attempt) => attempt.status !== 'passed' && attempt.status !== 'skipped');
        const status = test.status === 'flaky' ? 'flaky' : test.status === 'unexpected' ? 'failed' : test.status === 'skipped' ? 'skipped' : 'passed';
        const errors = (failed?.errors ?? []).map((error) => error.message ?? '').join('\n');
        const title = [...path.slice(1), spec.title].join(' › ');
        results.push({
          id: `${spec.file} › ${test.projectName ? `[${test.projectName}] ` : ''}${title}`,
          title,
          file: spec.file,
          status,
          retried: attempts.length > 1,
          message: stripAnsi(errors).trim(),
          seconds: (last?.duration ?? 0) / 1000,
        });
      }
    }
  };
  walk(JSON.parse(text), []);
  return results;
}

const parsed = inputs.map((file) => {
  const text = readFileSync(file, 'utf8');
  const junit = text.trimStart().startsWith('<');
  return { file, junit, results: junit ? readJunit(text) : readPlaywrightJson(text) };
});
// Playwright writes JUnit and JSON for the same run: the JSON report wins (it knows projects and retries), so a
// JUnit file whose tests all appear in a JSON report is the same run and is not counted again.
const fileOf = (path) => path.split(/[\\/]/).slice(-2).join('/');
const key = (r) => `${fileOf(r.file)}|${r.title.split(' › ').at(-1)}`;
const jsonKeys = new Set(parsed.filter((run) => !run.junit).flatMap((run) => run.results.map(key)));
const runs = parsed.filter((run) => !run.junit || jsonKeys.size === 0 || !run.results.every((r) => jsonKeys.has(key(r))));

// One entry per test across all runs.
const tests = new Map();
for (const run of runs) {
  for (const result of run.results) {
    const entry = tests.get(result.id) ?? { ...result, statuses: [] };
    entry.statuses.push(result.status);
    if (result.message) entry.message = result.message;
    entry.seconds = Math.max(entry.seconds, result.seconds);
    tests.set(result.id, entry);
  }
}
const all = [...tests.values()];
const flaky = all.filter((t) => t.statuses.includes('flaky') || (t.statuses.includes('failed') && t.statuses.includes('passed')));
const failed = all.filter((t) => !flaky.includes(t) && t.statuses.includes('failed'));

const categorize = (message) => CATEGORIES.find(([, , pattern]) => pattern.test(message)) ?? ['other', 'Other', null, 'Read the trace and the first error line.'];
/** Same root cause = same category and the same first error line once numbers, ids and quotes are normalised. */
const signature = (message) =>
  (message.split('\n').find((line) => line.trim()) ?? '')
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27}\b/gi, '<id>')
    .replace(/\d+(\.\d+)?/g, 'N')
    .replace(/(["'`]).*?\1/g, '"…"')
    .trim()
    .slice(0, 160);

const groups = new Map();
for (const test of failed) {
  const [key, label, , advice] = categorize(test.message);
  const groupKey = `${key}|${signature(test.message)}`;
  const group = groups.get(groupKey) ?? { label, advice, example: test.message, tests: [] };
  group.tests.push(test);
  groups.set(groupKey, group);
}
const ordered = [...groups.values()].sort((a, b) => b.tests.length - a.tests.length);

const cell = (text) => text.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
const lines = [
  '# Test failure triage',
  '',
  `Runs: ${runs.length} (${runs.map((run) => relative(process.cwd(), run.file) || run.file).join(', ')}) · Tests: ${all.length} · Failed: ${failed.length} · Flaky: ${flaky.length}`,
  '',
];
if (failed.length === 0 && flaky.length === 0) lines.push('No failures and no flaky tests. ✅');
if (ordered.length > 0) {
  lines.push(`## Failures by root cause (${ordered.length} group${ordered.length === 1 ? '' : 's'})`, '');
  ordered.forEach((group, index) => {
    lines.push(`### ${index + 1}. ${group.label}: ${group.tests.length} test${group.tests.length === 1 ? '' : 's'}`, '');
    lines.push(`**Next step:** ${group.advice}`, '');
    lines.push('```', group.example.split('\n').slice(0, 6).join('\n').slice(0, 900), '```', '');
    group.tests.slice(0, 10).forEach((test) => lines.push(`- ${test.id}`));
    if (group.tests.length > 10) lines.push(`- … and ${group.tests.length - 10} more`);
    lines.push('');
  });
}
if (flaky.length > 0) {
  lines.push('## Flaky (failed, then passed on retry or in another run)', '', '| Test | Results | First error |', '|---|---|---|');
  flaky.forEach((test) => lines.push(`| ${cell(test.id)} | ${test.statuses.join(', ')} | ${cell(test.message.split('\n')[0] ?? '').slice(0, 140)} |`));
  lines.push('', 'Flaky tests are bugs: find the race in the trace (shared data, missing wait for state), do not add retries.', '');
}
const slowest = all.filter((test) => test.seconds > 0).sort((a, b) => b.seconds - a.seconds).slice(0, 5);
if (slowest.length > 0) {
  lines.push('## Slowest tests', '', '| Test | Seconds |', '|---|---|');
  slowest.forEach((test) => lines.push(`| ${cell(test.id)} | ${test.seconds.toFixed(1)} |`));
  lines.push('');
}

const markdown = lines.join('\n');
if (summaryOnly) {
  console.info(markdown);
} else {
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(out, `${markdown}\n`);
  console.info(markdown);
  console.info(`\nWritten to ${out}`);
}
