import { resolve } from 'node:path';
import { env } from './env';

/** Test accounts by role (credentials from .env). Tests start as DEFAULT_ROLE; switch with test.use({ role: '<name>' }). */
export const ROLES = {
  {{ROLE_ACCOUNTS}}
} as const;

export type Role = keyof typeof ROLES;
export const DEFAULT_ROLE: Role = '{{DEFAULT_ROLE}}';

/** Where each role's browser session is saved (git-ignored). Absolute, so runs started from another folder find it. */
export const storageStateFor = (role: Role): string => resolve(__dirname, '../../.auth', `${role}.json`);
