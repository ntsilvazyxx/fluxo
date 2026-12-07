import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import mariadb from 'mariadb';
import { HML_DATABASE, HML_DB_SERVER_ID, HML_TEST_DATABASE } from '../backend/src/config/hml.js';
import { loadBlock02Plan } from './hml-block02-plan.mjs';
import { check, loadIncrementalPlan } from './hml-incremental-plan.mjs';
import {
  accountFor, acquireMigrationLock, connectionOptions, CONNECTOR, hash, HOST, MigrationError, PORT,
  statementsFor, verifyApproval, verifySession,
} from './hml-migration-policy.mjs';

export const M22_EXECUTOR_VERSION = 'M22-3307-1.0.0';
export const M22_MANIFEST_VERSION = 'M22-20261207';

const manifestUrl = new URL('./hml-migration-manifest-M22-diligences.json', import.meta.url);
const candidateDir = new URL('../backend/prisma/hml-candidates/', import.meta.url);
const trustUrl = new URL('./hml-migration-trust.json', import.meta.url);
const databases = [HML_TEST_DATABASE, HML_DATABASE];
const modes = ['Diagnosticar', 'Aplicar', 'Verificar'];

function readProtected(file) {
  check(existsSync(file) && realpathSync(file).toLowerCase() === resolve(file).toLowerCase() && lstatSync(file).isFile(), 'CAMINHO');
  return readFileSync(file);
}

export function validateM22Statements(sqlText) {
  check(!/\bDROP\s+TABLE\b/i.test(sqlText) && !/\bDROP\s+COLUMN\b/i.test(sqlText), 'DDL_DESTRUTIVO_PROIBIDO');
  return statementsFor(sqlText);
}

export function loadM22Plan() {
  const initial = loadIncrementalPlan();
  const block = loadBlock02Plan();
  check(initial.files.length === 15 && block.files.length === 6, 'BASE');

  const manifestBytes = readFileSync(manifestUrl);
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  check(manifest.version === M22_MANIFEST_VERSION, 'MANIFESTO');
  check(manifest.baseline?.migrations === 21, 'BASE');

  const sqlBytes = readFileSync(new URL(`${manifest.migration.name}/migration.sql`, candidateDir));
  const sqlSha256 = hash(sqlBytes);
  check(sqlSha256 === manifest.migration.sha256, 'HASH');

  const statements = validateM22Statements(sqlBytes.toString('utf8'));
  const executorSha256 = hash(readFileSync(new URL(import.meta.url)));
  const manifestSha256 = hash(manifestBytes);

  return {
    executorVersion: M22_EXECUTOR_VERSION,
    executorSha256,
    manifestVersion: M22_MANIFEST_VERSION,
    manifestSha256,
    sqlSha256,
    migration: {
      ...manifest.migration,
      statements,
    },
    baselineMigrations: [...initial.files, ...block.files],
  };
}

export function minimumM22Grants(database) {
  accountFor(database);
  const escaped = database.replaceAll('_', '\\_');
  return [
    `REFERENCES,SELECT,TRIGGER ON ${escaped}.*`,
    `INSERT,UPDATE ON ${database}._prisma_migrations`,
    `CREATE,INSERT,SELECT ON ${database}.diligence_rule_sets`,
    `CREATE,INSERT,SELECT ON ${database}.diligence_rule_steps`,
    `ALTER,SELECT ON ${database}.task_cycles`,
    `ALTER,SELECT,DROP ON ${database}.task_diligences`,
  ].sort();
}

async function readMigrationRows(conn) {
  return conn.query(
    `SELECT migration_name, checksum, finished_at, rolled_back_at
     FROM _prisma_migrations
     ORDER BY started_at ASC, migration_name ASC`,
  );
}

async function verifyPostState(conn, database, plan) {
  const rows = await readMigrationRows(conn);
  check(rows.length === 22, 'CONTAGEM_MIGRACOES');
  const m22Row = rows.find((r) => r.migration_name === plan.migration.name);
  check(m22Row && m22Row.checksum === plan.sqlSha256 && m22Row.finished_at && !m22Row.rolled_back_at, 'MIGRACAO_M22_AUSENTE');

  const [{ tableCount }] = await conn.query(
    `SELECT COUNT(*) AS tableCount FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?`,
    [database],
  );
  check(Number(tableCount) === 62, 'CONTAGEM_TABELAS');

  const [seedSet] = await conn.query(
    `SELECT id, code, maxDiligences, status, isDefault FROM diligence_rule_sets WHERE code = 'OPERATIONAL_DEFAULT'`,
  );
  check(seedSet && seedSet.maxDiligences === 3 && seedSet.status === 'APPROVED' && Number(seedSet.isDefault) === 1, 'SEED_PADRAO');

  const steps = await conn.query(
    `SELECT position, days, unit FROM diligence_rule_steps WHERE ruleSetId = ? ORDER BY position ASC`,
    [seedSet.id],
  );
  check(
    steps.length === 3 &&
      steps[0].days === 7 && steps[0].unit === 'BUSINESS_DAYS' &&
      steps[1].days === 5 && steps[1].unit === 'BUSINESS_DAYS' &&
      steps[2].days === 3 && steps[2].unit === 'BUSINESS_DAYS',
    'PASSOS_PADRAO',
  );
  return { migrations: rows.length, tables: Number(tableCount), defaultRuleSetId: seedSet.id };
}

export async function runM22({ mode, database, url, approvalPath, env = process.env }) {
  check(modes.includes(mode), 'MODO');
  check(databases.includes(database), 'DESTINO');
  const plan = loadM22Plan();
  const options = connectionOptions(url, database, env);
  const conn = await mariadb.createConnection(options);
  try {
    await verifySession(conn, { database, account: accountFor(database), serverId: HML_DB_SERVER_ID });
    const rows = await readMigrationRows(conn);

    if (mode === 'Diagnosticar') {
      return {
        mode,
        database,
        connector: CONNECTOR,
        host: HOST,
        port: PORT,
        executorVersion: plan.executorVersion,
        executorSha256: plan.executorSha256,
        manifestSha256: plan.manifestSha256,
        sqlSha256: plan.sqlSha256,
        appliedMigrations: rows.length,
        pendingM22: !rows.some((r) => r.migration_name === plan.migration.name && r.finished_at && !r.rolled_back_at),
      };
    }

    if (mode === 'Verificar') {
      const state = await verifyPostState(conn, database, plan);
      return { mode, database, verified: true, ...state };
    }

    // Aplicar: exige aprovação assinada e baseline exato de 21 migrações
    const trust = JSON.parse(readFileSync(trustUrl, 'utf8'));
    check(approvalPath, 'APROVACAO_PENDENTE');
    const envelope = JSON.parse(readProtected(approvalPath).toString('utf8'));
    const approved = verifyApproval(envelope, trust, {
      mode,
      database,
      executorVersion: plan.executorVersion,
      executorSha256: plan.executorSha256,
      manifestSha256: plan.manifestSha256,
      sqlSha256: plan.sqlSha256,
    });
    check(approved, 'APROVACAO_INVALIDA');
    check(rows.length === 21, 'BASELINE_DIVERGENTE');

    const release = await acquireMigrationLock(conn, database);
    try {
      const id = randomUUID();
      await conn.query(
        `INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
         VALUES (?, ?, NULL, ?, NULL, NULL, UTC_TIMESTAMP(3), 0)`,
        [id, plan.sqlSha256, plan.migration.name],
      );
      for (const stmt of plan.migration.statements) {
        await conn.query(stmt);
      }
      await conn.query(
        `UPDATE _prisma_migrations SET finished_at = UTC_TIMESTAMP(3), applied_steps_count = ? WHERE id = ?`,
        [plan.migration.statements.length, id],
      );
      const state = await verifyPostState(conn, database, plan);
      return { mode, database, applied: true, ...state };
    } finally {
      await release();
    }
  } finally {
    await conn.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { values } = parseArgs({
    options: {
      mode: { type: 'string', default: 'Diagnosticar' },
      database: { type: 'string', default: HML_TEST_DATABASE },
      approval: { type: 'string' },
    },
  });
  const url = values.database === HML_TEST_DATABASE
    ? process.env.HML_DDL_TEST_DATABASE_URL
    : process.env.HML_DDL_APP_DATABASE_URL;
  runM22({ mode: values.mode, database: values.database, url, approvalPath: values.approval })
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
    })
    .catch((error) => {
      console.error(error instanceof MigrationError ? error.code : error.message);
      process.exitCode = 1;
    });
}
