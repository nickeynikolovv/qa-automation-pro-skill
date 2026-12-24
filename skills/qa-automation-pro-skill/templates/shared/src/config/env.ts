import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// Load the project's .env by this file's location, not process.cwd(): runs started from another folder
// (IDE opened at a parent folder, `-c <path>/playwright.config.ts`) would otherwise find no .env.
// Variables already set in the environment (CI) still win: dotenv never overrides them.
dotenv.config({ path: resolve(__dirname, '../../.env'), quiet: true });

// @if api
/** Keeps a trailing slash so relative endpoint paths resolve under the base path (e.g. /api/v1/). */
const withTrailingSlash = (url: string): string => (url.endsWith('/') ? url : `${url}/`);

// @endif
const EnvSchema = z.object({
  // @if ui
  BASE_URL: z.string().url(),
  TEST_ID_ATTRIBUTE: z.string().min(1).default('{{TEST_ID_ATTRIBUTE}}'),
  // @endif
  // @if api
  API_URL: z.string().url().transform(withTrailingSlash),
  // @endif
  // @if auth
  TEST_USERNAME: z.string().min(1, 'is required'),
  TEST_PASSWORD: z.string().min(1, 'is required'),
  {{EXTRA_AUTH_ENV_SCHEMA}}
  // @endif
  // @if db
  DATABASE_URL: z.string().optional(),
  // @endif
  // @if visual
  /** Set by scripts/visual.sh: the visual project only runs inside the pinned Docker image. */
  VISUAL: z
    .string()
    .optional()
    .transform((value) => value === '1' || value === 'true'),
  // @endif
  // @if jest
  HTTP_DEBUG: z
    .string()
    .optional()
    .transform((value) => value === '1' || value === 'true'),
  // @endif
  CI: z
    .string()
    .optional()
    .transform((value) => !!value && value !== 'false' && value !== '0'),
});

// Empty values (e.g. an unset CI variable) count as missing, so defaults apply.
const definedValues = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ''));
const parsed = EnvSchema.safeParse(definedValues);

if (!parsed.success) {
  const issues = parsed.error.issues.map((issue) => `  - ${issue.path.map(String).join('.')}: ${issue.message}`);
  throw new Error(`Invalid environment configuration (see .env.example):\n${issues.join('\n')}`);
}

/** Validated, typed configuration. Import this instead of reading process.env directly. */
export const env = parsed.data;
export type Env = typeof env;
