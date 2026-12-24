#!/usr/bin/env node
/**
 * OpenAPI -> zod: generates the API contract from the spec instead of writing schemas by hand.
 *
 *   node scripts/openapi-gen.mjs <openapi.json|yaml> [--out src/schemas/generated] [--strict-objects]
 *   node scripts/openapi-gen.mjs <spec> --coverage [--tests tests]     API coverage report only
 *
 * Writes (re-run whenever the spec changes; never edit the output by hand):
 *   <out>/schemas.ts      one zod schema + inferred type per components.schemas entry
 *   <out>/operations.ts   every operation: method, relative path, path params, JSON response schemas
 * --coverage writes reports/api-coverage.md: which operations the tests call (matched by operationId or path).
 * Supports OpenAPI 3.0 and 3.1 (JSON; YAML when the `yaml` package is installed in the project). No network.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';

const argv = process.argv.slice(2);
const opts = { spec: '', out: 'src/schemas/generated', tests: 'tests', coverage: false, strictObjects: false };
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (arg === '--out') opts.out = argv[++i];
  else if (arg === '--tests') opts.tests = argv[++i];
  else if (arg === '--coverage') opts.coverage = true;
  else if (arg === '--strict-objects') opts.strictObjects = true;
  else if (arg === '--help') {
    console.info('Usage: node scripts/openapi-gen.mjs <openapi.json|yaml> [--out dir] [--strict-objects] [--coverage [--tests dir]]');
    process.exit(0);
  } else if (!opts.spec) opts.spec = arg;
  else fail(`Unexpected argument ${arg}`);
}
function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(2);
}
if (!opts.spec) fail('Pass the path of the OpenAPI spec (download it first, e.g. to docs/openapi.json).');
if (!existsSync(opts.spec)) fail(`Spec not found: ${opts.spec}`);

function loadSpec(file) {
  const text = readFileSync(file, 'utf8');
  if (text.trimStart().startsWith('{')) return JSON.parse(text);
  const require = createRequire(join(process.cwd(), 'package.json'));
  for (const name of ['yaml', 'js-yaml']) {
    try {
      const lib = require(name);
      return name === 'yaml' ? lib.parse(text) : lib.load(text);
    } catch (error) {
      if (error?.code !== 'MODULE_NOT_FOUND') throw error;
    }
  }
  return fail('YAML spec: install a parser first (npm install --save-dev yaml) or convert the spec to JSON.');
}

const spec = loadSpec(opts.spec);
if (!spec.openapi && !spec.swagger) fail('Not an OpenAPI document (no "openapi" field).');
if (spec.swagger) fail('Swagger 2.0 is not supported: convert it to OpenAPI 3 first.');
const components = spec.components?.schemas ?? {};

// --- schema -> zod ------------------------------------------------------------------------------
const ident = (name) => {
  const base = String(name).replace(/[^A-Za-z0-9_$]+(.)?/g, (_, c) => (c ? c.toUpperCase() : '')).replace(/^[^A-Za-z_$]+/, '');
  return `${base.charAt(0).toUpperCase()}${base.slice(1)}` || 'Schema';
};
const names = new Map(Object.keys(components).map((key) => [key, `${ident(key)}Schema`]));
const refName = (ref) => {
  const match = /^#\/components\/schemas\/(.+)$/.exec(ref);
  if (!match) return null;
  const key = decodeURIComponent(match[1].replace(/~1/g, '/').replace(/~0/g, '~'));
  return names.get(key) ?? null;
};
const literal = (value) => JSON.stringify(value);
const propKey = (key) => (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : literal(key));

/** Names referenced (directly or nested) by a schema, for ordering and cycle detection. */
function refsOf(schema, found = new Set()) {
  if (!schema || typeof schema !== 'object') return found;
  if (Array.isArray(schema)) {
    schema.forEach((item) => refsOf(item, found));
    return found;
  }
  if (typeof schema.$ref === 'string') {
    const name = refName(schema.$ref);
    if (name) found.add(name);
  }
  for (const value of Object.values(schema)) refsOf(value, found);
  return found;
}

let lazyNames = new Set();
/** inAllOf: parts of an allOf are merged, so none of them may reject the others' properties. */
function zod(schema, depth = 0, inAllOf = false) {
  if (!schema || typeof schema !== 'object' || depth > 40) return 'z.unknown()';
  if (schema.$ref) {
    const name = refName(schema.$ref);
    if (!name) return 'z.unknown() /* unsupported $ref */';
    return lazyNames.has(name) ? `z.lazy(() => ${name})` : name;
  }
  let types = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : [];
  const nullable = schema.nullable === true || types.includes('null');
  types = types.filter((t) => t !== 'null');
  const wrap = (expr) => (nullable ? `${expr}.nullable()` : expr);

  if ('const' in schema) return wrap(`z.literal(${literal(schema.const)})`);
  if (Array.isArray(schema.enum)) {
    const values = schema.enum.filter((v) => v !== null);
    if (values.length === 0) return 'z.null()';
    const expr = values.every((v) => typeof v === 'string')
      ? `z.enum([${values.map(literal).join(', ')}])`
      : values.length === 1
        ? `z.literal(${literal(values[0])})`
        : `z.union([${values.map((v) => `z.literal(${literal(v)})`).join(', ')}])`;
    return schema.enum.includes(null) ? `${expr}.nullable()` : wrap(expr);
  }
  for (const key of ['oneOf', 'anyOf']) {
    if (Array.isArray(schema[key])) {
      const parts = schema[key].map((s) => zod(s, depth + 1));
      return wrap(parts.length === 1 ? parts[0] : `z.union([${parts.join(', ')}])`);
    }
  }
  if (Array.isArray(schema.allOf)) {
    const parts = schema.allOf.map((s) => zod(s, depth + 1, true));
    return wrap(parts.reduce((acc, part) => `z.intersection(${acc}, ${part})`));
  }
  const type = types[0] ?? (schema.properties ? 'object' : schema.items ? 'array' : undefined);
  switch (type) {
    case 'string':
      return wrap('z.string()');
    case 'integer':
      return wrap('z.number().int()');
    case 'number':
      return wrap('z.number()');
    case 'boolean':
      return wrap('z.boolean()');
    case 'array':
      return wrap(`z.array(${zod(schema.items ?? {}, depth + 1)})`);
    case 'object': {
      const required = new Set(schema.required ?? []);
      const props = Object.entries(schema.properties ?? {}).map(
        ([key, value]) => `${propKey(key)}: ${zod(value, depth + 1)}${required.has(key) ? '' : '.optional()'}`,
      );
      const extra = schema.additionalProperties;
      if (props.length === 0 && extra && typeof extra === 'object') return wrap(`z.record(z.string(), ${zod(extra, depth + 1)})`);
      if (props.length === 0 && extra === true) return wrap('z.record(z.string(), z.unknown())');
      const object = `z.object({ ${props.join(', ')} })`;
      return wrap(opts.strictObjects && extra === false && !inAllOf ? `${object}.strict()` : object);
    }
    default:
      return wrap('z.unknown()');
  }
}

// Order schemas so every reference is declared before use; cycles become z.lazy.
const keys = Object.keys(components);
const deps = new Map(keys.map((key) => [names.get(key), refsOf(components[key])]));
const ordered = [];
const state = new Map();
const visit = (name, stack) => {
  if (state.get(name) === 'done') return;
  if (state.get(name) === 'visiting') {
    stack.slice(stack.indexOf(name)).forEach((n) => lazyNames.add(n));
    return;
  }
  state.set(name, 'visiting');
  for (const dep of deps.get(name) ?? []) if (deps.has(dep)) visit(dep, [...stack, name]);
  state.set(name, 'done');
  ordered.push(name);
};
keys.forEach((key) => visit(names.get(key), []));
const keyByName = new Map(keys.map((key) => [names.get(key), key]));

const header = (what) =>
  [`// Generated by scripts/openapi-gen.mjs from ${relative(process.cwd(), resolve(opts.spec)).split('\\').join('/')}: ${what}`, '// Do not edit by hand: change the spec (or the generator options) and re-run `npm run gen:api`.', ''].join('\n');

const schemaLines = [header('the API contract as zod schemas.'), "import { z } from 'zod';", ''];
for (const name of ordered) {
  const source = components[keyByName.get(name)];
  if (source?.description) schemaLines.push(`/** ${String(source.description).replace(/\*\//g, '* /').split('\n')[0]} */`);
  const body = zod(source);
  schemaLines.push(
    lazyNames.has(name) ? `export const ${name}: z.ZodType<unknown> = z.lazy(() => ${body});` : `export const ${name} = ${body};`,
    `export type ${name.replace(/Schema$/, '')} = z.infer<typeof ${name}>;`,
    '',
  );
}

// --- operations ---------------------------------------------------------------------------------
const METHODS = ['get', 'put', 'post', 'delete', 'patch', 'head', 'options'];
const operations = [];
for (const [path, item] of Object.entries(spec.paths ?? {})) {
  for (const method of METHODS) {
    const op = item?.[method];
    if (!op) continue;
    const id = op.operationId ? op.operationId.replace(/[^A-Za-z0-9_$]/g, '_') : `${method}${ident(path.replace(/[{}]/g, ''))}`;
    const responses = Object.entries(op.responses ?? {}).map(([status, response]) => {
      const content = response?.content ?? {};
      const json = Object.entries(content).find(([type]) => /json/.test(type))?.[1];
      return { status, schema: json?.schema ? zod(json.schema) : 'null' };
    });
    operations.push({ id, method: method.toUpperCase(), path: path.replace(/^\//, ''), params: [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]), responses, summary: op.summary ?? '' });
  }
}

const usedSchemas = [...new Set(operations.flatMap((op) => op.responses.flatMap((r) => r.schema.match(/\b\w+Schema\b/g) ?? [])))].sort();
const opLines = [
  header('every operation with its JSON response schemas.'),
  "import { z } from 'zod';",
  usedSchemas.length ? `import { ${usedSchemas.join(', ')} } from './schemas';` : '',
  '',
  '/** Paths are relative (no leading slash) so they resolve under API_URL, which keeps its trailing slash. */',
  'export const operations = {',
  ...operations.map((op) =>
    [
      op.summary ? `  /** ${op.summary.replace(/\*\//g, '* /')} */` : '',
      `  ${propKey(op.id)}: {`,
      `    method: '${op.method}',`,
      `    path: ${literal(op.path)},`,
      `    params: [${op.params.map(literal).join(', ')}],`,
      `    responses: { ${op.responses.map((r) => `${propKey(r.status)}: ${r.schema}`).join(', ')} },`,
      '  },',
    ]
      .filter(Boolean)
      .join('\n'),
  ),
  '} as const;',
  '',
  'export type OperationId = keyof typeof operations;',
  '',
  '/** Fills path parameters: buildPath("pet/{petId}", { petId: 1 }) -> "pet/1". Values are URL-encoded. */',
  'export function buildPath(path: string, params: Record<string, string | number> = {}): string {',
  '  return path.replace(/\\{([^}]+)\\}/g, (_, name: string) => {',
  '    const value = params[name];',
  '    if (value === undefined) throw new Error(`Missing path parameter "${name}" for ${path}`);',
  '    return encodeURIComponent(String(value));',
  '  });',
  '}',
  '',
  '/** Schema for a documented status, to validate a response body against the contract. */',
  'export function responseSchema(id: OperationId, status: number): z.ZodType | null {',
  '  const responses: Record<string, z.ZodType | null> = operations[id].responses;',
  '  // A documented status without a JSON body maps to null; undocumented statuses fall back to `default`.',
  '  return String(status) in responses ? (responses[String(status)] ?? null) : (responses.default ?? null);',
  '}',
  '',
];

// --- coverage -----------------------------------------------------------------------------------
function coverage() {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (entry === 'node_modules' || entry.startsWith('.')) continue;
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.[cm]?[jt]s$/.test(entry)) files.push(full);
    }
  };
  for (const dir of [opts.tests, 'src/api', 'src/services']) if (existsSync(dir)) walk(dir);
  const code = files.map((file) => readFileSync(file, 'utf8')).join('\n');
  const rows = operations.map((op) => {
    // A path counts as used when its static part appears in a string, e.g. 'pet/' for 'pet/{petId}'.
    const staticPath = op.path.replace(/\{[^}]+\}.*$/, '');
    const byId = new RegExp(`\\b${op.id}\\b`).test(code);
    const byPath = staticPath.length > 1 && ["'", '"', '`'].some((quote) => code.includes(`${quote}${staticPath}`));
    return { ...op, used: byId || byPath };
  });
  const used = rows.filter((r) => r.used).length;
  const lines = [
    '# API coverage',
    '',
    `Operations: ${rows.length} · Referenced by tests or services: ${used} (${rows.length ? Math.round((used / rows.length) * 100) : 0}%)`,
    '',
    'Heuristic: an operation counts when its operationId or the static part of its path appears in the code.',
    '',
    '| Operation | Method | Path | Used |',
    '|---|---|---|---|',
    ...rows.map((r) => `| ${r.id} | ${r.method} | ${r.path} | ${r.used ? '✅' : '—'} |`),
  ];
  mkdirSync('reports', { recursive: true });
  writeFileSync('reports/api-coverage.md', `${lines.join('\n')}\n`);
  console.info(lines.join('\n'));
  console.info('\nWritten to reports/api-coverage.md');
}

if (opts.coverage) {
  coverage();
} else {
  mkdirSync(resolve(opts.out), { recursive: true });
  writeFileSync(join(opts.out, 'schemas.ts'), `${schemaLines.join('\n')}\n`);
  writeFileSync(join(opts.out, 'operations.ts'), `${opLines.filter((line, i, all) => !(line === '' && all[i - 1] === '')).join('\n')}\n`);
  console.info(`✔ ${ordered.length} schemas (${lazyNames.size} recursive) and ${operations.length} operations -> ${opts.out}/`);
  console.info('  Next: npm run format, then validate responses with responseSchema(id, status) or the named schemas.');
  console.info(`  Spec: ${spec.info?.title ?? 'untitled'} ${spec.info?.version ?? ''} (OpenAPI ${spec.openapi})`);
  if (dirname(opts.out) === '.') console.info('  Tip: keep generated code under src/schemas/generated/.');
}
