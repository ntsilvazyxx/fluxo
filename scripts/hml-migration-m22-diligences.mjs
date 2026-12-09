import { appendFileSync, existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import mariadb from 'mariadb';
import { HML_DATABASE, HML_DB_DIRECTORY, HML_DB_SERVER_ID, HML_TEST_DATABASE } from '../backend/src/config/hml.js';
import { loadBlock02Plan } from './hml-block02-plan.mjs';
import { check, isHash, loadIncrementalPlan } from './hml-incremental-plan.mjs';
import {
  accountFor, acquireMigrationLock, connectionOptions, CONNECTOR, hash, HOST, MigrationError, PORT,
  readStructureFingerprints, statementsFor, verifySession,
} from './hml-migration-policy.mjs';

export const M22_EXECUTOR_VERSION = 'M22-3307-1.0.3';
export const M22_MANIFEST_VERSION = 'M22-20261207';
export const M22_EXPECTED_BASELINE_STRUCTURE = '64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b';
export const M22_EXPECTED_TRIGGERS = '105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce';

const manifestUrl = new URL('./hml-migration-manifest-M22-diligences.json', import.meta.url);
const candidateDir = new URL('../backend/prisma/hml-candidates/', import.meta.url);
const dbRoot = dirname(HML_DB_DIRECTORY);
const databases = [HML_TEST_DATABASE, HML_DATABASE];
const modes = ['Planejar', 'Diagnosticar', 'Aplicar', 'Verificar'];
const present = (value) => typeof value === 'string' && value.trim().length > 0;

function readProtected(file) {
  check(existsSync(file) && realpathSync(file).toLowerCase() === resolve(file).toLowerCase() && lstatSync(file).isFile(), 'CAMINHO');
  return readFileSync(file);
}

export function validateM22Statements(sqlText) {
  check(!/\bDROP\s+TABLE\b/i.test(sqlText) && !/\bDROP\s+COLUMN\b/i.test(sqlText), 'DDL_DESTRUTIVO_PROIBIDO');
  const statements = statementsFor(sqlText);
  const allowedPattern = /^(CREATE TABLE `diligence_rule_(sets|steps)`|ALTER TABLE `(task_cycles|task_diligences|diligence_rule_steps)`|INSERT INTO `diligence_rule_(sets|steps)`)\s/i;
  check(statements.length === 9 && statements.every((stmt) => allowedPattern.test(stmt)), 'INSTRUCOES_M22');
  return statements;
}

export function loadM22Plan() {
  const initial = loadIncrementalPlan();
  const block = loadBlock02Plan();
  check(initial.files.length === 15 && block.files.length === 6, 'BASE');

  const manifestBytes = readFileSync(manifestUrl);
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  check(manifest.version === M22_MANIFEST_VERSION, 'MANIFESTO');
  check(manifest.baseline?.migrations === 21 && manifest.baseline?.previousStructureSha256 === M22_EXPECTED_BASELINE_STRUCTURE, 'BASE');

  const sqlBytes = readFileSync(new URL(`${manifest.migration.name}/migration.sql`, candidateDir));
  const sqlSha256 = hash(sqlBytes);
  check(sqlSha256 === manifest.migration.sha256, 'HASH');

  const statements = validateM22Statements(sqlBytes.toString('utf8'));
  const executorSha256 = hash(readFileSync(new URL(import.meta.url)));
  const manifestSha256 = hash(manifestBytes);

  return Object.freeze({
    executorVersion: M22_EXECUTOR_VERSION,
    executorSha256,
    manifestVersion: M22_MANIFEST_VERSION,
    manifestSha256,
    sqlSha256,
    expectedBaselineStructure: M22_EXPECTED_BASELINE_STRUCTURE,
    expectedTriggers: M22_EXPECTED_TRIGGERS,
    migration: {
      ...manifest.migration,
      statements,
    },
    baselineMigrations: [...initial.files, ...block.files],
  });
}

export function minimumM22Grants(database) {
  accountFor(database);
  const escaped = database.replaceAll('_', '\\_');
  return [
    `REFERENCES,SELECT,TRIGGER ON ${escaped}.*`,
    `INSERT,UPDATE ON ${database}._prisma_migrations`,
    `CREATE,INSERT,SELECT ON ${database}.diligence_rule_sets`,
    `ALTER,CREATE,INSERT,SELECT ON ${database}.diligence_rule_steps`,
    `ALTER,SELECT ON ${database}.task_cycles`,
    `ALTER,INDEX,SELECT ON ${database}.task_diligences`,
  ].sort();
}

export function verifyM22Grants(rows, database, grants) {
  const required = minimumM22Grants(database);
  check(Array.isArray(grants) && JSON.stringify([...grants].sort()) === JSON.stringify(required), 'PRIVILEGIOS');
  const escaped = database.replaceAll('_', '\\_');
  const allowed = new Set(['CREATE', 'INSERT', 'UPDATE', 'SELECT', 'ALTER', 'INDEX', 'TRIGGER', 'REFERENCES']);
  const current = [];
  let requireTls = false;
  for (const row of rows) {
    const grant = String(Object.values(row)[0]);
    const match = /^GRANT ([A-Z ,]+) ON ([^ ]+) TO /i.exec(grant);
    check(match && !/WITH\s+GRANT\s+OPTION|PROXY/i.test(grant), 'PRIVILEGIOS');
    if (/\bREQUIRE SSL\s*$/i.test(grant)) requireTls = true;
    const [, privileges, identifier] = match;
    if (privileges.trim().toUpperCase() === 'USAGE' && identifier === '*.*') continue;
    const scope = identifier.replaceAll('`', '').replaceAll('\\\\', '\\');
    const [db, table, ...rest] = scope.split('.');
    const privList = privileges.split(',').map((item) => item.trim().toUpperCase()).sort();
    check(!rest.length && privList.every((p) => allowed.has(p)) &&
      (table === '*' ? db === escaped : db === database && /^[a-z0-9_]+$/.test(table)), 'PRIVILEGIOS');
    current.push(`${privList.join(',')} ON ${scope}`);
  }
  check(requireTls && JSON.stringify(current.sort()) === JSON.stringify(required), 'PRIVILEGIOS_TLS');
}

const reviewed = new WeakSet();

export function reviewM22Approval(record, plan, database, mode, caSha256, now = Date.now()) {
  accountFor(database);
  check(modes.includes(mode), 'MODO');
  check(
    record?.status === 'aprovado' &&
    record.dba?.decision === 'aprovado' &&
    record.operation?.decision === 'aprovado' &&
    /^[a-z\d._-]{1,80}$/i.test(record.ticket ?? '') &&
    [record.dba?.name, record.operation?.name, record.dba?.reference, record.operation?.reference,
      record.operator, record.tlsEvidence, record.recovery, record.revocation, record.quiescenceEvidence].every(present) &&
    record.executorVersion === plan.executorVersion &&
    record.executorSha256 === plan.executorSha256 &&
    record.manifestVersion === plan.manifestVersion &&
    record.manifestSha256 === plan.manifestSha256 &&
    record.sqlSha256 === plan.sqlSha256 &&
    record.caSha256 === caSha256,
    'APROVACAO_PENDENTE',
  );
  const from = Date.parse(record.from);
  const until = Date.parse(record.until);
  check(from <= now && now < until && until - from <= 8 * 3600_000, 'JANELA');

  const target = record.targets?.[database];
  check(
    target?.account === accountFor(database) &&
    Array.isArray(target.modes) && target.modes.includes(mode) &&
    target.fromMigrations === 21 && target.toMigrations === 22 &&
    target.initialStructure === plan.expectedBaselineStructure &&
    target.triggersSha256 === plan.expectedTriggers &&
    isHash(target.backupSha256) && present(target.backupFile),
    'ESCOPO_APROVACAO',
  );
  check(JSON.stringify([...(target.grants ?? [])].sort()) === JSON.stringify(minimumM22Grants(database)), 'PRIVILEGIOS');

  const approval = Object.freeze({
    ticket: record.ticket,
    database,
    mode,
    from,
    until,
    caSha256,
    executorSha256: plan.executorSha256,
    manifestSha256: plan.manifestSha256,
    sqlSha256: plan.sqlSha256,
    backupFile: target.backupFile,
    backupSha256: target.backupSha256,
    grants: Object.freeze([...target.grants]),
  });
  reviewed.add(approval);
  return approval;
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
    `SELECT COUNT(*) AS tableCount FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'`,
    [database],
  );
  check(Number(tableCount) === 62, 'CONTAGEM_TABELAS');

  const fingerprints = await readStructureFingerprints(conn, database);
  check(fingerprints.triggers === plan.expectedTriggers, 'TRIGGERS');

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
  return {
    migrations: rows.length,
    tables: Number(tableCount),
    triggers: fingerprints.triggers,
    structure: fingerprints.structure,
    defaultRuleSetId: seedSet.id,
  };
}

export async function runM22({ mode, database, approvalPath, password }) {
  check(modes.includes(mode) && databases.includes(database), 'DESTINO');
  const plan = loadM22Plan();
  if (mode === 'Planejar') {
    return {
      ...plan,
      baselineMigrations: plan.baselineMigrations.length,
      grants: databases.map((db) => ({ database: db, account: accountFor(db), grants: minimumM22Grants(db) })),
    };
  }

  const tls = join(dbRoot, 'tls-staging');
  const logs = join(dbRoot, 'logs');
  const ca = join(tls, 'ca.pem');
  const caSha256 = hash(readProtected(ca));
  const account = accountFor(database);

  let approval = null;
  if (mode === 'Aplicar') {
    check(present(approvalPath), 'APROVACAO_PENDENTE');
    const record = JSON.parse(readProtected(approvalPath).toString('utf8'));
    approval = reviewM22Approval(record, plan, database, mode, caSha256);
    const backupBytes = readProtected(join(tls, approval.backupFile));
    check(hash(backupBytes) === approval.backupSha256, 'BACKUP');
  }

  check(present(password) && password.length <= 1024, 'CREDENCIAL');
  const options = connectionOptions(
    `mysql://${account}:${encodeURIComponent(password)}@${HOST}:${PORT}/${database}`,
    database,
    { ...process.env, DB_TRANSPORT: 'tls', DB_TLS_CA_FILE: ca },
  );

  check(realpathSync(logs).toLowerCase() === resolve(logs).toLowerCase(), 'CAMINHO');
  const auditFile = join(logs, `m22-diligences-${database}-${randomUUID()}.jsonl`);
  appendFileSync(auditFile, '', { flag: 'wx', mode: 0o600 });
  const audit = (event) => appendFileSync(auditFile, JSON.stringify({
    at: new Date().toISOString(),
    executorVersion: plan.executorVersion,
    database,
    mode,
    ...event,
  }) + '\n', { flush: true });

  const conn = await mariadb.createConnection(options);
  try {
    audit({ state: 'start' });
    await verifySession(conn, database);
    const rows = await readMigrationRows(conn);

    if (mode === 'Diagnosticar') {
      const fingerprints = await readStructureFingerprints(conn, database);
      const result = {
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
        structure: fingerprints.structure,
        triggers: fingerprints.triggers,
        pendingM22: !rows.some((r) => r.migration_name === plan.migration.name && r.finished_at && !r.rolled_back_at),
      };
      audit({ state: 'diagnostic', ...result });
      return result;
    }

    if (mode === 'Verificar') {
      const state = await verifyPostState(conn, database, plan);
      audit({ state: 'verified', ...state });
      return { mode, database, verified: true, ...state };
    }

    // Aplicar
    check(reviewed.has(approval), 'APROVACAO_PENDENTE');
    check(rows.length === 21, 'BASELINE_DIVERGENTE');
    const preFingerprints = await readStructureFingerprints(conn, database);
    check(preFingerprints.structure === plan.expectedBaselineStructure && preFingerprints.triggers === plan.expectedTriggers, 'ESTRUTURA');

    verifyM22Grants(await conn.query('SHOW GRANTS FOR CURRENT_USER'), database, approval.grants);

    const lockKey = await acquireMigrationLock(conn, database);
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
        `UPDATE _prisma_migrations SET finished_at = UTC_TIMESTAMP(3), applied_steps_count = ? WHERE id = ? AND finished_at IS NULL`,
        [plan.migration.statements.length, id],
      );
      const state = await verifyPostState(conn, database, plan);
      audit({ state: 'applied', ticket: approval.ticket, ...state });
      return { mode, database, ticket: approval.ticket, applied: true, ...state };
    } finally {
      await conn.query('SELECT RELEASE_LOCK(?)', [lockKey]).catch(() => undefined);
    }
  } catch (error) {
    audit({ state: 'failed', code: error instanceof MigrationError ? error.code : 'OPERACAO_RECUSADA' });
    throw error;
  } finally {
    await conn.end();
  }
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] ?? '')).href) {
  const { values } = parseArgs({
    options: {
      mode: { type: 'string', default: 'Planejar' },
      database: { type: 'string', default: HML_TEST_DATABASE },
      approval: { type: 'string' },
    },
  });
  const password = values.mode === 'Planejar' ? undefined : JSON.parse(readFileSync(0, 'utf8')).password;
  runM22({ mode: values.mode, database: values.database, approvalPath: values.approval, password })
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
    })
    .catch((error) => {
      console.error(error instanceof MigrationError ? error.code : error.message);
      process.exitCode = 1;
    });
}
