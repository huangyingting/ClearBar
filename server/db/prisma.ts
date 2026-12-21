import { AsyncLocalStorage } from 'node:async_hooks';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client';
import type { Prisma } from './generated/prisma/client';
import type { Database, DatabaseRow } from './connection';
import { postgresConnection, postgresParameters } from './connection';

const globalPrisma = globalThis as typeof globalThis & {
  studioPrisma?: PrismaClient;
  studioPrismaUrl?: string;
  studioJobsPool?: Database;
  studioJobsPoolUrl?: string;
};
const transactionContext = new AsyncLocalStorage<Prisma.TransactionClient>();

/**
 * The schema Prisma qualifies model queries with. Raw SQL follows the
 * connection's search_path, which test fixtures set through the URL's
 * `options=-c search_path=...`; model queries need the same schema named.
 */
function prismaSchema(rawUrl: string) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.searchParams.get('schema') ?? (parsed.searchParams.get('options') ?? '').match(/search_path=([A-Za-z0-9_]+)/)?.[1];
  } catch {
    return undefined;
  }
}

export function prismaClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required for Prisma database access.');
  if (globalPrisma.studioPrisma && globalPrisma.studioPrismaUrl !== url) {
    void globalPrisma.studioPrisma.$disconnect().catch(() => {});
    delete globalPrisma.studioPrisma;
  }
  if (!globalPrisma.studioPrisma) {
    // Prisma 7 queries through node-postgres. Its pool has no connect timeout by
    // default, so set the same bounds as the application's own pool.
    const schema = prismaSchema(url);
    const adapter = new PrismaPg(
      { connectionString: url, max: 10, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000 },
      schema ? { schema } : undefined,
    );
    globalPrisma.studioPrisma = new PrismaClient({
      adapter,
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : [],
    });
    globalPrisma.studioPrismaUrl = url;
  }
  return globalPrisma.studioPrisma;
}

/**
 * pg-boss supervision and instance bookkeeping run outside application
 * transactions and rely on node-postgres semantics: multi-statement scripts
 * and parameter type inference. Prisma prepares every statement with text
 * bindings, so that SQL uses a small dedicated pool on the same database.
 */
function jobsPool() {
  const url = process.env.DATABASE_URL!;
  if (globalPrisma.studioJobsPool && globalPrisma.studioJobsPoolUrl !== url) {
    void globalPrisma.studioJobsPool.close().catch(() => {});
    delete globalPrisma.studioJobsPool;
  }
  globalPrisma.studioJobsPool ??= postgresConnection(url, 4);
  globalPrisma.studioJobsPoolUrl = url;
  return globalPrisma.studioJobsPool;
}

export async function closePrismaConnection() {
  const prisma = globalPrisma.studioPrisma, pool = globalPrisma.studioJobsPool;
  delete globalPrisma.studioPrisma;
  delete globalPrisma.studioPrismaUrl;
  delete globalPrisma.studioJobsPool;
  delete globalPrisma.studioJobsPoolUrl;
  await Promise.all([prisma?.$disconnect(), pool?.close()]);
}

function advisoryQuery(sql: string) {
  return /^\s*SELECT\s+pg_advisory_xact_lock\(/i.test(sql)
    ? `SELECT 1 AS locked FROM (${sql}) AS advisory_lock`
    : sql;
}

function deserializableQuery(sql: string) {
  // pg-boss relies on node-postgres type inference that Prisma's text bindings do not provide.
  const regclass = sql.match(/^\s*SELECT\s+to_regclass\((.+)\)\s+as\s+name\s*;?\s*$/is);
  const supported = regclass ? `SELECT to_regclass(${regclass[1]})::text AS name` : sql;
  return /\.job_common\b/i.test(supported)
    ? supported.replace(/\b(id|source_id|source_root_id)\s*=\s*(\$\d+)(?!\s*::)/gi, '$1 = $2::uuid')
    : supported;
}

export function prismaConnection(): Database {
  const prisma = prismaClient();
  const executor = () => transactionContext.getStore() ?? prisma;
  const query = async (sql: string, values: unknown[] = []) =>
    executor().$queryRawUnsafe<DatabaseRow[]>(advisoryQuery(postgresParameters(sql)), ...values);
  return {
    prepare(sql) {
      return {
        get: async (...values) => (await query(sql, values))[0],
        all: (...values) => query(sql, values),
        run: async (...values) => {
          const statement = postgresParameters(sql);
          if (/\bRETURNING\b/i.test(statement)) return (await executor().$queryRawUnsafe<DatabaseRow[]>(statement, ...values)).length;
          return executor().$executeRawUnsafe(statement, ...values);
        },
      };
    },
    exec: async sql => { await executor().$executeRawUnsafe(postgresParameters(sql)); },
    executeSql: async (sql, values = []) => {
      if (!transactionContext.getStore()) return jobsPool().executeSql(sql, values);
      const statement = deserializableQuery(advisoryQuery(sql));
      if (/^\s*(?:SELECT|WITH|SHOW|EXPLAIN|VALUES)\b/i.test(statement) || /\bRETURNING\b/i.test(statement)) {
        return { rows: await executor().$queryRawUnsafe<DatabaseRow[]>(statement, ...values) };
      }
      await executor().$executeRawUnsafe(statement, ...values);
      return { rows: [] };
    },
    transaction: operation => transactionContext.getStore() ? operation() : prisma.$transaction(
      transaction => transactionContext.run(transaction, operation),
      { maxWait: 5000, timeout: 30000 },
    ),
    close: closePrismaConnection,
  };
}
