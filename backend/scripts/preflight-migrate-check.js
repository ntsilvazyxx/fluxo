import mariadb from 'mariadb';
import { buildDatabaseConnection, parseDatabaseUrl, runDatabaseCommand } from '../src/infrastructure/database/connection-policy.js';

async function preflightCheck() {
  const url = process.env.DATABASE_URL;
  const { host, port, database, user } = parseDatabaseUrl(url);
  if (host !== '127.0.0.1' || port !== 3306 ||
      database !== 'seaf_gestao_integration_2' || user !== 'seaf_it2_migrate') {
    console.error('[PREFLIGHT-MIGRATE] Destino ou conta de integração não autorizado.');
    process.exitCode = 1;
    return;
  }

  // 2. Conexao real na mesma URL
  const conn = await mariadb.createConnection({
    ...buildDatabaseConnection(url),
    connectTimeout: 5000,
  });

  try {
    const [row] = await conn.query('SELECT CURRENT_USER() AS u, DATABASE() AS db, @@port AS p, VERSION() AS v');
    if (row.db !== 'seaf_gestao_integration_2') {
      throw new Error(`Banco conectado diverge: ${row.db}`);
    }
    if (!row.u.startsWith('seaf_it2_migrate@')) {
      throw new Error(`Usuario conectado diverge: ${row.u}`);
    }

    const tables = await conn.query('SHOW TABLES');
    if (tables.length !== 0) {
      throw new Error(`O banco seaf_gestao_integration_2 nao esta vazio! Contem ${tables.length} tabelas.`);
    }

    console.info(JSON.stringify({
      status: 'APROVADO',
      servidor: row.v,
      porta: Number(row.p),
      bancoAtivo: row.db,
      totalTabelas: tables.length,
      migracaoBloqueada: true,
    }, null, 2));
  } finally {
    await conn.end();
  }
}

await runDatabaseCommand('[PREFLIGHT-MIGRATE]', preflightCheck);
