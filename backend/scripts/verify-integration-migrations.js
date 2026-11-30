import mariadb from 'mariadb';
import { expectedMigrations, MIGRATION_NAMES } from './integration-guard.js';
import { buildDatabaseConnection, parseDatabaseUrl, runDatabaseCommand } from '../src/infrastructure/database/connection-policy.js';

async function verifyMigrations() {
  const url = process.env.DATABASE_URL;
  const { host, port, database, user } = parseDatabaseUrl(url);
  if (host !== '127.0.0.1' || port !== 3306 || database !== 'seaf_gestao_integration_2' ||
      !['seaf_it2_run', 'seaf_it2_migrate'].includes(user)) {
    console.error('[VERIFY-MIGRATE] Destino ou conta de integração não autorizado.');
    process.exitCode = 1;
    return;
  }

  const conn = await mariadb.createConnection({
    ...buildDatabaseConnection(url),
    connectTimeout: 5000,
  });

  try {
    const [info] = await conn.query('SELECT CURRENT_USER() AS u, DATABASE() AS db, VERSION() AS v');
    const tables = await conn.query('SHOW TABLES');
    const migrations = await conn.query(
      'SELECT migration_name AS name, checksum, finished_at AS finished, rolled_back_at AS rolledBack FROM _prisma_migrations ORDER BY migration_name'
    );

    const expected = expectedMigrations();
    const comparison = [];
    let allValid = true;

    for (const exp of expected) {
      const found = migrations.find((m) => m.name === exp.name);
      const isOk = Boolean(found && found.finished && !found.rolledBack && found.checksum === exp.checksum);
      if (!isOk) allValid = false;
      comparison.push({
        name: exp.name,
        applied: Boolean(found),
        finished: Boolean(found?.finished),
        rolledBack: Boolean(found?.rolledBack),
        checksumMatch: found?.checksum === exp.checksum,
      });
    }

    const unexpected = migrations.filter((m) => !MIGRATION_NAMES.includes(m.name));
    if (unexpected.length > 0) allValid = false;

    console.info(JSON.stringify({
      status: allValid && migrations.length === 11 ? 'APROVADO' : 'DIVERGENCIA',
      servidor: info.v,
      bancoAtivo: info.db,
      totalTabelas: tables.length,
      totalMigracoesAplicadas: migrations.length,
      esperado: 11,
      todasValidas: allValid,
      migracoesInesperadas: unexpected.length,
      detalhes: comparison,
    }, null, 2));

    if (!allValid || migrations.length !== 11) {
      process.exitCode = 1;
    }
  } finally {
    await conn.end();
  }
}

await runDatabaseCommand('[VERIFY-MIGRATE]', verifyMigrations);
