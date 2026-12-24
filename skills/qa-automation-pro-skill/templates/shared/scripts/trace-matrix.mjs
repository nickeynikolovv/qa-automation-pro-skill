#!/usr/bin/env node
/**
 * Requirements traceability: which requirement is covered by which test, and did those tests pass.
 *
 *   node scripts/trace-matrix.mjs [--requirements docs/requirements.csv] [--results reports/junit.xml]
 *                                 [--tests tests] [--out reports/traceability.md] [--strict]
 *
 * Link a test to a requirement by tagging it with the requirement id (Jira-style KEY-123):
 *   Playwright: test('...', { tag: ['@smoke', '@AUTH-12'] }, ...)  or on a test.describe
 *   Jest:       it('rejects a duplicate email @USERS-7', ...)
 * Requirements file: CSV with the columns id,title,priority (P1/P2/P3); extra columns are ignored.
 * --results joins pass/fail from JUnit XML. --strict exits 1 when a P1 requirement is not covered or fails.
 * No dependencies, no network.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const options = { requirements: 'docs/requirements.csv', results: '', tests: 'tests', out: 'reports/traceability.md', strict: false };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const key = argv[i].replace(/^--/, '');
  if (key === 'strict') options.strict = true;
  else if (key === 'help') {
    console.info('Usage: node scripts/trace-matrix.mjs [--requirements file.csv] [--results junit.xml] [--tests dir] [--out file] [--strict]');
    process.exit(0);
  } else if (key in options) options[key] = argv[++i];
  else {
    console.error(`Unknown option ${argv[i]}`);
    process.exit(2);
  }
}
if (!options.results && existsSync('reports/junit.xml')) options.results = 'reports/junit.xml';

const ID = /@([A-Z][A-Z0-9]+-\d+)\b/g;

// --- requirements -------------------------------------------------------------------------------
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const endField = () => {
    row.push(field.trim());
    field = '';
  };
  const endRow = () => {
    endField();
    if (row.some((value) => value !== '')) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') endField();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else field += char;
  }
  endRow();
  return rows;
}

if (!existsSync(options.requirements)) {
  console.error(`Requirements file not found: ${options.requirements} (CSV with id,title,priority).`);
  process.exit(2);
}
const [header = [], ...rows] = parseCsv(readFileSync(options.requirements, 'utf8')).filter((r) => !r[0]?.startsWith('#'));
const column = (name) => header.findIndex((h) => h.toLowerCase() === name);
const [idCol, titleCol, priorityCol] = [column('id'), column('title'), column('priority')];
if (idCol === -1) {
  console.error(`${options.requirements} needs an "id" column.`);
  process.exit(2);
}
const requirements = rows.map((r) => ({ id: r[idCol], title: r[titleCol] ?? '', priority: (r[priorityCol] ?? '').toUpperCase() }));

// --- tests: declarations, their tags, and describe scopes ---------------------------------------
const listFiles = (dir) =>
  readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (entry === 'node_modules' || entry.startsWith('.')) return [];
    return statSync(full).isDirectory() ? listFiles(full) : /\.(spec|test)\.[cm]?[jt]sx?$/.test(entry) ? [full] : [];
  });

/** Index of the bracket that closes the one at `start`, skipping strings, template literals and comments. */
function matchingBracket(code, start) {
  const open = code[start];
  const close = { '(': ')', '{': '}', '[': ']' }[open];
  let depth = 0;
  for (let i = start; i < code.length; i++) {
    const char = code[i];
    if (char === '/' && code[i + 1] === '/') i = code.indexOf('\n', i) === -1 ? code.length : code.indexOf('\n', i);
    else if (char === '/' && code[i + 1] === '*') i = code.indexOf('*/', i + 2) + 1 || code.length;
    else if (char === '"' || char === "'" || char === '`') {
      for (i++; i < code.length && code[i] !== char; i++) if (code[i] === '\\') i++;
    } else if (char === open) depth++;
    else if (char === close && --depth === 0) return i;
  }
  return code.length;
}

const DECLARATION = /\b(describe|test|it)(?:\.(only|skip|fixme|fail|todo|concurrent))?\s*\(\s*(['"`])((?:\\.|(?!\3).)*)\3/g;
const links = new Map(); // requirement id -> [{ test, file }]
const untagged = [];
let testCount = 0;

for (const file of existsSync(options.tests) ? listFiles(options.tests) : []) {
  const code = readFileSync(file, 'utf8');
  const rel = relative(process.cwd(), file);
  const scopes = []; // describe blocks: { end, ids, title }
  for (const match of code.matchAll(DECLARATION)) {
    const [, kind, , , title] = match;
    if (kind === 'test' && /^test\.(describe|step|use|beforeEach|afterEach|beforeAll|afterAll|extend|info)/.test(code.slice(match.index, match.index + 20))) continue;
    const callStart = code.indexOf('(', match.index);
    const callEnd = matchingBracket(code, callStart);
    // Tags live in the title or the options object, i.e. before the callback starts.
    const callback = code.slice(callStart, callEnd).search(/(async\s*)?\(\s*(\{[^)]*\})?\s*(,\s*\w+)?\s*\)\s*=>|function\s*\(/);
    const head = code.slice(callStart, callback === -1 ? callEnd : callStart + callback);
    const ownIds = [...head.matchAll(ID)].map((m) => m[1]);
    while (scopes.length && scopes.at(-1).end < match.index) scopes.pop();
    if (kind === 'describe') {
      scopes.push({ end: callEnd, ids: ownIds, title });
      continue;
    }
    testCount++;
    const name = [...scopes.map((s) => s.title), title].join(' › ');
    const ids = [...new Set([...scopes.flatMap((s) => s.ids), ...ownIds])];
    if (ids.length === 0) untagged.push(`${rel} › ${name}`);
    for (const id of ids) {
      const list = links.get(id) ?? [];
      list.push({ test: name.replace(ID, '').replace(/\s+/g, ' ').trim(), file: rel });
      links.set(id, list);
    }
  }
}

// --- results ------------------------------------------------------------------------------------
const results = [];
if (options.results && existsSync(options.results)) {
  const xml = readFileSync(options.results, 'utf8');
  for (const m of xml.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const name = (m[1].match(/\bname="([^"]*)"/)?.[1] ?? '').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    const body = m[3] ?? '';
    results.push({ name, status: /<(failure|error)\b/.test(body) ? 'failed' : /<skipped\b/.test(body) ? 'skipped' : 'passed' });
  }
}
const normalise = (text) => text.replace(ID, '').replace(/[›>]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
/** Titles built in a loop (`${name}`) match any text in that position. */
const matcher = (testName) => {
  const pattern = normalise(testName)
    .split(/\$\{[^}]*\}/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.+');
  return new RegExp(`(^|\\s)${pattern}$`);
};
const statusOf = (testName) => {
  const full = matcher(testName);
  const own = matcher(testName.split(' › ').at(-1) ?? '');
  const hits = results.filter((r) => full.test(normalise(r.name)) || own.test(normalise(r.name)));
  if (hits.length === 0) return 'not run';
  return hits.some((r) => r.status === 'failed') ? 'failed' : hits.every((r) => r.status === 'skipped') ? 'skipped' : 'passed';
};

// --- report -------------------------------------------------------------------------------------
const known = new Set(requirements.map((r) => r.id));
const rowsOut = requirements.map((req) => {
  const tests = links.get(req.id) ?? [];
  const statuses = tests.map((t) => statusOf(t.test));
  let status = 'NOT COVERED';
  if (tests.length > 0) {
    if (results.length === 0) status = 'covered';
    else if (statuses.includes('failed')) status = 'FAILING';
    else if (statuses.every((s) => s === 'passed')) status = 'verified';
    else status = statuses.includes('passed') ? 'partly run' : 'not run';
  }
  return { ...req, tests, status };
});
const orphans = [...links.keys()].filter((id) => !known.has(id));
const covered = rowsOut.filter((r) => r.tests.length > 0).length;
const pct = requirements.length ? Math.round((covered / requirements.length) * 100) : 0;
const cell = (text) => String(text).replace(/\|/g, '\\|');
/** Loop-generated titles (`for ${name}`) read better with a placeholder than with template syntax. */
const testCell = (title) => cell(title.replace(/\$\{\s*([\w.]+)\s*\}/g, (_, expr) => `‹${expr.split('.').pop()}›`));

const lines = [
  '# Requirements traceability',
  '',
  `Requirements: ${requirements.length} · Covered: ${covered} (${pct}%) · Tests: ${testCount} · Untagged tests: ${untagged.length}` +
    (results.length ? ` · Results: ${options.results}` : ' · Results: none (pass --results reports/junit.xml)'),
  '',
  '| Requirement | Priority | Title | Status | Tests |',
  '|---|---|---|---|---|',
  ...rowsOut.map((r) => `| ${r.id} | ${r.priority || '-'} | ${cell(r.title)} | ${r.status} | ${r.tests.map((t) => testCell(t.test)).join('<br>') || '-'} |`),
];
if (orphans.length) lines.push('', `**Tags with no matching requirement** (typo or missing row): ${orphans.map((id) => `@${id}`).join(', ')}`);
if (untagged.length) lines.push('', `<details><summary>Tests without a requirement tag (${untagged.length})</summary>`, '', ...untagged.map((t) => `- ${t}`), '', '</details>');
const markdown = lines.join('\n');

mkdirSync(dirname(resolve(options.out)), { recursive: true });
writeFileSync(options.out, `${markdown}\n`);
console.info(markdown);
console.info(`\nWritten to ${options.out}`);

const blocking = rowsOut.filter((r) => r.priority === 'P1' && (r.status === 'NOT COVERED' || r.status === 'FAILING'));
if (options.strict && blocking.length > 0) {
  console.error(`\n✖ ${blocking.length} P1 requirement(s) not covered or failing: ${blocking.map((r) => r.id).join(', ')}`);
  process.exit(1);
}
