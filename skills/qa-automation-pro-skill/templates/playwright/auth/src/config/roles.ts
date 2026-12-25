import { env } from './env';

/** Test accounts by role (credentials from .env). Tests start as DEFAULT_ROLE; switch with test.use({ role: 'admin' }). */
export const ROLES = {
  {{ROLE_ACCOUNTS}}
} as const;

export type Role = keyof typeof ROLES;
export const DEFAULT_ROLE: Role = '{{DEFAULT_ROLE}}';

/** Where each role's browser session is saved (git-ignored). */
export const storageStateFor = (role: Role): string => `.auth/${role}.json`;
