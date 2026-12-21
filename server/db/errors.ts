/**
 * The PostgreSQL SQLSTATE (or network error code) behind a database error, so
 * callers can tell a missing table or a lost connection from anything else.
 * node-postgres sets `code` directly. Prisma wraps raw-query failures as P2010
 * and, since Prisma 7's driver adapters, keeps the SQLSTATE in
 * `meta.driverAdapterError.cause.originalCode` (Prisma 6 used `meta.code`).
 */
export function databaseErrorCode(error: unknown): string | null {
  if (!(error instanceof Error) || !('code' in error) || typeof error.code !== 'string') return null;
  if (error.code !== 'P2010' || !('meta' in error) || !error.meta || typeof error.meta !== 'object') return error.code;
  const meta = error.meta as { code?: unknown; driverAdapterError?: { cause?: { originalCode?: unknown } } };
  const original = meta.driverAdapterError?.cause?.originalCode ?? meta.code;
  return typeof original === 'string' ? original : error.code;
}
