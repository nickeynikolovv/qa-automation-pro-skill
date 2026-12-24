// @if postgres
import pg from 'pg';
// @endif
// @if mysql
import mysql from 'mysql2/promise';
// @endif

/**
 * Minimal database access for VERIFYING state the application wrote.
 * Rules:
 *  - Connect with a read-only user. Tests verify; they do not write to the database.
 *  - Always pass values as parameters, never build SQL with string concatenation.
 *  - Keep SQL in src/db/queries, not in tests.
 */
export interface DbClient {
  query<Row extends Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<Row[]>;
  close(): Promise<void>;
}

// @if postgres
class PostgresClient implements DbClient {
  constructor(private readonly pool: pg.Pool) {}

  async query<Row extends Record<string, unknown>>(sql: string, params: readonly unknown[] = []): Promise<Row[]> {
    const result = await this.pool.query(sql, [...params]);
    return result.rows as Row[];
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export async function createDbClient(connectionString: string): Promise<DbClient> {
  const pool = new pg.Pool({ connectionString, max: 2, statement_timeout: 10_000 });
  // Fail fast with a clear error if the database is unreachable.
  await pool.query('SELECT 1');
  return new PostgresClient(pool);
}
// @endif
// @if mysql
class MysqlClient implements DbClient {
  constructor(private readonly pool: mysql.Pool) {}

  async query<Row extends Record<string, unknown>>(sql: string, params: readonly unknown[] = []): Promise<Row[]> {
    const [rows] = await this.pool.query(sql, [...params]);
    return rows as unknown as Row[];
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export async function createDbClient(connectionString: string): Promise<DbClient> {
  const pool = mysql.createPool({ uri: connectionString, connectionLimit: 2 });
  // Fail fast with a clear error if the database is unreachable.
  await pool.query('SELECT 1');
  return new MysqlClient(pool);
}
// @endif
