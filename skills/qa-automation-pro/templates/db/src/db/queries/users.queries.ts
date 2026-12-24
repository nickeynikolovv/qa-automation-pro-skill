import type { DbClient } from '../DbClient';

// TODO(adapt): real table and column names.
export type UserRow = {
  id: string | number;
  email: string;
  first_name: string;
  last_name: string;
};

const SQL = {
  // @if postgres
  findUserByEmail: 'SELECT id, email, first_name, last_name FROM users WHERE email = $1',
  // @endif
  // @if mysql
  findUserByEmail: 'SELECT id, email, first_name, last_name FROM users WHERE email = ?',
  // @endif
} as const;

/** Returns the user row, or undefined if it does not exist (yet). */
export async function findUserByEmail(db: DbClient, email: string): Promise<UserRow | undefined> {
  const rows = await db.query<UserRow>(SQL.findUserByEmail, [email]);
  return rows[0];
}
