import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '@prisma/client';
import { buildDatabaseConnection } from './connection-policy.js';

export { parseDatabaseUrl } from './connection-policy.js';

export function createPrismaClient(databaseUrl = process.env.DATABASE_URL, options = {}) {
  const adapter = new PrismaMariaDb({
    ...buildDatabaseConnection(databaseUrl),
    connectionLimit: options.connectionLimit ?? 5,
    acquireTimeout: options.acquireTimeout ?? 10_000,
  });
  return new PrismaClient({
    adapter,
    ...(options.countQueries && { log: [{ emit: 'event', level: 'query' }] }),
  });
}
