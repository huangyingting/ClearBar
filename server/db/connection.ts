import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool, type PoolClient, type QueryResult } from 'pg';

export type DatabaseRow = Record<string, unknown>;
export interface Statement {
  get(...values: unknown[]): Promise<DatabaseRow | undefined>;
  all(...values: unknown[]): Promise<DatabaseRow[]>;
  run(...values: unknown[]): Promise<number>;
}
export interface Database {
  prepare(sql: string): Statement;
  exec(sql: string): Promise<void>;
  executeSql(sql: string, values?: unknown[]): Promise<{ rows: DatabaseRow[] }>;
  transaction<T>(operation: () => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export function postgresParameters(sql: string): string {
  let index = 0;
  return sql.replace(/'(?:''|[^'])*'|"(?:\"\"|[^"])*"|\?/g, token => token === '?' ? `$${++index}` : token);
}

export function postgresConnection(connectionString: string, max = 10): Database {
  const pool = new Pool({ connectionString, max, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000 });
  const context = new AsyncLocalStorage<PoolClient>();
  let closing: Promise<void> | undefined;
  pool.on('error', error => console.error('PostgreSQL idle connection failed:', error.name));
  /** Every statement's result; a multi-statement script returns one per statement. */
  async function statements(sql: string, values: unknown[] = []) {
    const client = context.getStore();
    if (closing && !client) throw new Error('The database is closing.');
    const result: QueryResult<DatabaseRow> | QueryResult<DatabaseRow>[] = await (client ?? pool).query<DatabaseRow>(sql, values);
    return Array.isArray(result) ? result : [result];
  }
  async function query(sql: string, values: unknown[] = []) {
    const final = (await statements(sql, values)).at(-1);
    if (!final) throw new Error('PostgreSQL returned no statement result.');
    return final;
  }
  return {
    prepare(sql) {
      return {
        get: async (...values) => (await query(postgresParameters(sql), values)).rows[0],
        all: async (...values) => (await query(postgresParameters(sql), values)).rows,
        run: async (...values) => (await query(postgresParameters(sql), values)).rowCount ?? 0,
      };
    },
    exec: async sql => { await query(postgresParameters(sql)); },
    // Like pg-boss's own adapter, return the rows of every statement of a multi-statement script.
    executeSql: async (sql, values = []) => ({ rows: (await statements(sql, values)).flatMap(result => result.rows) }),
    async transaction(operation) {
      if (context.getStore()) return operation();
      if (closing) throw new Error('The database is closing.');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await context.run(client, operation);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    close() { return closing ??= pool.end(); },
  };
}
