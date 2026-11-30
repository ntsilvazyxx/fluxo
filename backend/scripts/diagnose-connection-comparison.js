import mariadb from 'mariadb';
import { createPrismaClient } from '../src/infrastructure/database/prisma.js';
import { buildDatabaseConnection, reportDatabaseFailure, runDatabaseCommand } from '../src/infrastructure/database/connection-policy.js';
import { validateIntegrationEnvironment, writableIntegrationDatabase } from './integration-guard.js';

await runDatabaseCommand('[DIAGNOSTICO]', async () => {
  const url = validateIntegrationEnvironment(process.env);
  writableIntegrationDatabase(process.env);
  const options = buildDatabaseConnection(url);
  const tests = [
    ['driver direto', async () => {
      const connection = await mariadb.createConnection({ ...options, connectTimeout: 5000 });
      try { await connection.query('SELECT 1'); }
      finally { await connection.end(); }
    }],
    ['pool do driver', async () => {
      const pool = mariadb.createPool({ ...options, connectionLimit: 1, acquireTimeout: 5000 });
      try { await pool.query('SELECT 1'); }
      finally { await pool.end(); }
    }],
    ['cliente Prisma', async () => {
      const client = createPrismaClient(url, { connectionLimit: 1, acquireTimeout: 5000 });
      try { await client.$queryRaw`SELECT 1`; }
      finally { await client.$disconnect(); }
    }],
  ];
  for (const [label, check] of tests) {
    try {
      await check();
      console.info(label, 'Conexão disponível.');
    } catch (error) {
      reportDatabaseFailure(label, error);
      process.exitCode = 1;
    }
  }
});
