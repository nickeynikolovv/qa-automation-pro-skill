#!/usr/bin/env node
/**
 * Maps a web page for test automation when the Playwright MCP browser is not available.
 * Prints what locators should be built from: the accessibility tree (roles + accessible names),
 * test-id attributes, forms and their fields, and the page's network calls to /api-like URLs.
 *
 * Usage (run from a project where @playwright/test is installed):
 *   node <skill-dir>/scripts/explore.mjs <url> [more urls...] [--login <loginUrl> [--role admin]]
 *                                         [--attr data-test] [--headed]
 *
 *   --login                log in first through a standard form (fields found by role/label), then explore.
 *                          Credentials come from .env or the environment, never from the command line:
 *                          TEST_USERNAME / TEST_PASSWORD
 *   --role                 use TEST_<ROLE>_USERNAME / TEST_<ROLE>_PASSWORD instead (needs --login)
 *   --attr                 test-id attribute to list (default: tries data-testid, data-test, data-qa, data-cy)
 *
 * Read the output, then write locators in this order: getByRole(name) > getByLabel/Text > getByTestId > CSS.
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};
const valueFlags = new Set(['--login', '--role', '--attr']);
const urls = args.filter((arg, i) => !arg.startsWith('--') && !valueFlags.has(args[i - 1]));

if (urls.length === 0) {
  console.error('Usage: node explore.mjs <url> [more urls...] [--login <url> [--role admin]] [--attr data-test] [--headed]');
  process.exit(2);
}
if (args.some((arg) => /^--(user|pass)(=|$)/.test(arg))) {
  console.error('--user/--pass are not supported: commands end up in logs. Put TEST_USERNAME and TEST_PASSWORD in .env.');
  process.exit(2);
}

let username = '';
let password = '';
if (option('login')) {
  // Variables already set in the environment win over .env.
  if (existsSync('.env')) process.loadEnvFile('.env');
  const prefix = option('role') ? `TEST_${option('role').toUpperCase()}_` : 'TEST_';
  username = process.env[`${prefix}USERNAME`] ?? '';
  password = process.env[`${prefix}PASSWORD`] ?? '';
  if (!username || !password) {
    console.error(`Fill ${prefix}USERNAME and ${prefix}PASSWORD in .env first (run this from the project root; leave out --role for the default account).`);
    process.exit(2);
  }
}

let chromium;
try {
  ({ chromium } = createRequire(join(process.cwd(), 'package.json'))('@playwright/test'));
} catch {
  console.error('@playwright/test not found here. Run this from the test project after `npm install`.');
  process.exit(2);
}

const ATTRS = option('attr') ? [option('attr')] : ['data-testid', 'data-test', 'data-qa', 'data-cy'];

const browser = await chromium.launch({ headless: !args.includes('--headed') });
const context = await browser.newContext();
const page = await context.newPage();
const apiCalls = new Set();
page.on('request', (request) => {
  if (['xhr', 'fetch'].includes(request.resourceType())) apiCalls.add(`${request.method()} ${request.url().split('?')[0]}`);
});

try {
  if (option('login')) {
    await page.goto(option('login'));
    await page.getByRole('textbox').first().fill(username);
    await page.getByLabel(/password/i).or(page.locator('input[type="password"]')).first().fill(password);
    await page.getByRole('button', { name: /log ?in|sign ?in|submit/i }).first().click();
    await page.waitForLoadState('load');
    console.info(`Logged in, now at ${page.url()}`);
  }

  for (const url of urls) {
    await page.goto(url);
    await page.waitForLoadState('load');
    console.info(`\n${'='.repeat(100)}\n${await page.title()}  |  ${page.url()}\n${'='.repeat(100)}`);

    console.info('\n--- Accessibility tree (use these roles and names in getByRole) ---');
    console.info(await page.locator('body').ariaSnapshot());

    const testIds = await page.evaluate((attrs) => {
      const found = {};
      for (const attr of attrs) {
        const values = [...document.querySelectorAll(`[${attr}]`)].map((el) => el.getAttribute(attr));
        if (values.length > 0) found[attr] = [...new Set(values)];
      }
      return found;
    }, ATTRS);
    console.info('\n--- Test id attributes ---');
    if (Object.keys(testIds).length === 0) console.info(`none of: ${ATTRS.join(', ')} (rely on roles/labels)`);
    for (const [attr, values] of Object.entries(testIds)) console.info(`${attr} (${values.length}): ${values.join(', ')}`);

    const forms = await page.evaluate(() =>
      [...document.querySelectorAll('input, select, textarea')].map((el) => ({
        tag: el.tagName.toLowerCase(),
        type: el.getAttribute('type') ?? '',
        name: el.getAttribute('name') ?? '',
        id: el.id,
        label: el.labels?.[0]?.innerText.trim() ?? '',
        placeholder: el.getAttribute('placeholder') ?? '',
        ariaLabel: el.getAttribute('aria-label') ?? '',
        // For <input type="submit|button|reset"> the value is the accessible name; title is a last resort.
        value: ['submit', 'button', 'reset'].includes(el.getAttribute('type') ?? '') ? (el.getAttribute('value') ?? '') : '',
        title: el.getAttribute('title') ?? '',
        required: el.hasAttribute('required'),
      })),
    );
    console.info('\n--- Form fields ---');
    if (forms.length === 0) console.info('none');
    for (const field of forms) {
      const name =
        field.ariaLabel || field.label || field.value || field.placeholder || field.title ||
        (field.type === 'submit' ? 'Submit (browser default)' : '(no accessible name!)');
      console.info(`${field.tag}[${field.type || '-'}] name="${field.name}" id="${field.id}" -> accessible name: ${name}${field.required ? ' (required)' : ''}`);
    }
  }

  console.info('\n--- XHR/fetch calls seen (candidate API endpoints for setup and API tests) ---');
  console.info(apiCalls.size > 0 ? [...apiCalls].join('\n') : 'none');
} finally {
  await browser.close();
}
