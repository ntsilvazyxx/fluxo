import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '@prisma/client';
import { hmlActive, validateHmlTarget } from '../../config/hml.js';
import { buildDatabaseConnection } from './connection-policy.js';

export { parseDatabaseUrl } from './connection-policy.js';

const STRICT_SESSION_SQL_MODE =
  "SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION'";

export function createPrismaClient(databaseUrl = process.env.DATABASE_URL, options = {}) {
  const hml = hmlActive();
  if (hml) validateHmlTarget(databaseUrl, options.hmlTest || process.env.NODE_ENV === 'test' ? 'test' : 'application');
  const adapter = new PrismaMariaDb({
    ...buildDatabaseConnection(databaseUrl),
    initSql: STRICT_SESSION_SQL_MODE,
    connectionLimit: options.connectionLimit ?? 5,
    acquireTimeout: options.acquireTimeout ?? (hml ? 3_000 : 10_000),
  });
  return new PrismaClient({
    adapter,
    ...(options.countQueries && { log: [{ emit: 'event', level: 'query' }] }),
  });
}
