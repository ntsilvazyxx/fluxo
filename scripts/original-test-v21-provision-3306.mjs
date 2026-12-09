import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import mariadb from 'mariadb';
import { buildDatabaseConnection, parseDatabaseUrl } from '../backend/src/infrastructure/database/connection-policy.js';
import { hmlStructureDigest } from '../backend/src/infrastructure/database/hml-schema.js';
import { hash, MigrationError } from './hml-migration-policy.mjs';
import {
  EXPECTED_AFTER_TRIGGERS,
  EXPECTED_CA_SHA256,
  EXPECTED_SQL_MODE,
  EXPECTED_STRUCTURE,
  loadMigrations21,
  TARGET_DATADIR,
  TARGET_HOST,
  TARGET_PORT,
  TARGET_SERVER_ID,
} from './original-audit-repair-3306.mjs';

export const EXECUTOR_VERSION = 'T-3306-1.0.1';
export const TARGET_TEST_DATABASE = 'seaf_gestao_test_v21';
export const DDL_ACCOUNT = 'seaf_test_v21_ddl';
export const RUNTIME_ACCOUNT = 'seaf_test_v21_run';
export const FORBIDDEN_DATABASES = Object.freeze([
  'seaf_gestao_functional',
  'seaf_gestao_test',
  'seaf_gestao_recovery',
  'seaf_gestao_hml',
  'seaf_gestao_hml_test',
  'proleite',
  'phpmyadmin',
  'mysql',
]);
export const EXPECTED_DDL_GRANTS = Object.freeze([
  `ALTER,CREATE,DROP,INDEX,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE ON ${TARGET_TEST_DATABASE.replaceAll('_', '\\_')}.*`,
]);
export const EXPECTED_RUNTIME_GRANTS = Object.freeze([
  `DELETE,INSERT,SELECT,UPDATE ON ${TARGET_TEST_DATABASE.replaceAll('_', '\\_')}.*`,
]);

const LOCK_KEY = 'fluxo-original-3306-test-v21-provision';
const DEFAULT_APPROVAL_PATH = 'C:\\Projetos\\Fluxo-Backups-3306\\original-test-v21-3306-aprovacao.json';
const DEFAULT_CA_PATH = 'C:\\Projetos\\Fluxo-TLS-3306\\ca.pem';
const check = (ok, code) => { if (!ok) throw new MigrationError(code); };
const json = (v) => JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? String(x) : x));

export function planTestV21Provision(caPath = DEFAULT_CA_PATH) {
  check(!FORBIDDEN_DATABASES.includes(TARGET_TEST_DATABASE), 'DESTINO_PROIBIDO');
  const migrations = loadMigrations21();
  const executorSha256 = hash(readFileSync(new URL(import.meta.url)));
  const caSha256 = existsSync(caPath) ? hash(readFileSync(caPath)) : null;
  if (caSha256 !== null) check(caSha256 === EXPECTED_CA_SHA256, 'HASH_CA');
  const context = Object.freeze({
    executorVersion: EXECUTOR_VERSION,
    database: TARGET_TEST_DATABASE,
    host: TARGET_HOST,
    port: TARGET_PORT,
    serverId: TARGET_SERVER_ID,
    dataDirectory: TARGET_DATADIR,
    ddlAccount: DDL_ACCOUNT,
    runtimeAccount: RUNTIME_ACCOUNT,
    migrationsCount: migrations.files.length,
    manifestSha256: migrations.manifestSha256,
    executorSha256,
    caSha256: EXPECTED_CA_SHA256,
    expectedStructure: EXPECTED_STRUCTURE,
    expectedTriggers: EXPECTED_AFTER_TRIGGERS,
    sqlMode: EXPECTED_SQL_MODE,
  });
  return Object.freeze({
    context,
    migrations,
    ddlGrants: EXPECTED_DDL_GRANTS,
    runtimeGrants: EXPECTED_RUNTIME_GRANTS,
  });
}

export function reviewTestV21Approval(record, plan, now = Date.now()) {
  const from = Date.parse(record?.from);
  const until = Date.parse(record?.until);
  const requiredFields = ['ticket', 'operator', 'tlsEvidence', 'isolationEvidence'];
  check(record?.status === 'aprovado' &&
    record?.dba?.decision === 'aprovado' && record?.operation?.decision === 'aprovado' &&
    /^[a-z0-9._-]{1,80}$/i.test(record.ticket ?? '') &&
    requiredFields.every((k) => typeof record[k] === 'string' && record[k].trim().length > 0) &&
    Object.entries(plan.context).every(([k, v]) => record[k] === v) &&
    json(record.ddlGrants) === json(plan.ddlGrants) &&
    json(record.runtimeGrants) === json(plan.runtimeGrants), 'APROVACAO_PENDENTE');
  check(Number.isFinite(from) && Number.isFinite(until) && from <= now && now < until && until - from <= 8 * 3600_000, 'JANELA');
  return Object.freeze({ ticket: record.ticket, context: plan.context, from, until });
}

function buildTlsOptions(url, expectedUser, environment) {
  const info = parseDatabaseUrl(url);
  const uri = new URL(url);
  check(info.host === TARGET_HOST && Number(uri.port || 3306) === TARGET_PORT && info.port === TARGET_PORT &&
    info.database === TARGET_TEST_DATABASE && info.user === expectedUser &&
    info.user !== 'root' && Boolean(info.password) && environment.DB_TRANSPORT === 'tls', 'DESTINO_TLS');
  const caPath = environment.DB_TLS_CA_FILE;
  check(Boolean(caPath) && existsSync(caPath) && hash(readFileSync(caPath)) === EXPECTED_CA_SHA256, 'HASH_CA');
  return {
    ...buildDatabaseConnection(url, environment),
    initSql: `SET SESSION sql_mode = '${EXPECTED_SQL_MODE}'`,
    multipleStatements: false,
    connectTimeout: 5000,
    socketTimeout: 120_000,
    trace: false,
    debug: false,
    debugLen: 0,
    localInfile: false,
  };
}

async function verifyServerAndIsolation(connection, expectedUser, expectedGrants) {
  const [srv] = await connection.query(`SELECT DATABASE() AS db, CURRENT_USER() AS principal, @@port AS port,
    @@server_id AS serverId, @@datadir AS dataDirectory, VERSION() AS version,
    @@session.sql_mode AS sqlMode`);
  const normDir = String(srv.dataDirectory ?? '').replace(/\//g, '\\').toLowerCase();
  check(srv.db === TARGET_TEST_DATABASE && srv.principal === `${expectedUser}@${TARGET_HOST}` &&
    Number(srv.port) === TARGET_PORT && Number(srv.serverId) === TARGET_SERVER_ID &&
    normDir === TARGET_DATADIR.toLowerCase() && srv.version === '10.11.16-MariaDB' &&
    srv.sqlMode === EXPECTED_SQL_MODE, 'IDENTIDADE');
  const status = await connection.query("SHOW SESSION STATUS WHERE Variable_name IN ('Ssl_cipher','Ssl_version')");
  const ssl = Object.fromEntries(status.map((r) => [r.Variable_name, r.Value]));
  check(Boolean(ssl.Ssl_cipher) && /^TLSv1\.[23]$/.test(ssl.Ssl_version ?? ''), 'SESSAO_TLS');

  const schemas = (await connection.query('SHOW DATABASES')).map((r) => Object.values(r)[0]);
  check(schemas.includes(TARGET_TEST_DATABASE) &&
    schemas.every((s) => [TARGET_TEST_DATABASE, 'information_schema', 'performance_schema'].includes(s)), 'ISOLAMENTO_SCHEMAS');

  const grantRows = await connection.query('SHOW GRANTS FOR CURRENT_USER()');
  const current = [];
  let requireSsl = false;
  for (const row of grantRows) {
    const grant = String(Object.values(row)[0]);
    check(!/WITH GRANT OPTION|PROXY/i.test(grant), 'PRIVILEGIOS');
    if (/\bREQUIRE SSL\s*$/i.test(grant)) requireSsl = true;
    const match = /^GRANT ([A-Z ,]+) ON ([^ ]+) TO /i.exec(grant);
    check(Boolean(match), 'PRIVILEGIOS');
    const [, privs, ident] = match;
    if (privs === 'USAGE' && ident === '*.*') continue;
    const scope = ident.replaceAll('`', '').replaceAll('\\\\', '\\');
    const list = privs.split(',').map((s) => s.trim()).sort().join(',');
    current.push(`${list} ON ${scope}`);
  }
  check(requireSsl && json(current.sort()) === json([...expectedGrants].sort()), 'PRIVILEGIOS_TLS');
  return { ssl, visibleSchemas: schemas };
}

async function readTriggersFingerprint(connection) {
  const rows = await connection.query(`SELECT TRIGGER_NAME, EVENT_MANIPULATION, EVENT_OBJECT_TABLE, ACTION_ORDER,
    ACTION_TIMING, ACTION_STATEMENT, SQL_MODE, DEFINER FROM information_schema.TRIGGERS
    WHERE TRIGGER_SCHEMA = DATABASE() ORDER BY TRIGGER_NAME`);
  const payload = rows.map(({ DEFINER: _d, ...def }) => def);
  return {
    count: rows.length,
    digest: hash(json(payload)),
    hasUpdateGuard: rows.some((r) => r.TRIGGER_NAME === 'trg_audit_events_append_only_update'),
    hasDeleteGuard: rows.some((r) => r.TRIGGER_NAME === 'trg_audit_events_append_only_delete'),
    definers: [...new Set(rows.map((r) => r.DEFINER))],
  };
}

export async function runTestV21Provision(mode, environment = process.env) {
  const plan = planTestV21Provision(environment.DB_TLS_CA_FILE || DEFAULT_CA_PATH);
  if (mode === 'Planejar') {
    return { mode, status: 'planejado', context: plan.context, ddlGrants: plan.ddlGrants, runtimeGrants: plan.runtimeGrants };
  }

  if (mode === 'Aplicar') {
    const approvalPath = environment.SEAF_3306_TEST_V21_APPROVAL_FILE || DEFAULT_APPROVAL_PATH;
    check(existsSync(approvalPath) && !lstatSync(approvalPath).isSymbolicLink(), 'APROVACAO_AUSENTE');
    const approval = reviewTestV21Approval(JSON.parse(readFileSync(realpathSync(approvalPath), 'utf8')), plan);

    const conn = await mariadb.createConnection(buildTlsOptions(environment.SEAF_3306_TEST_V21_DDL_URL, DDL_ACCOUNT, environment));
    let locked = false;
    try {
      const { ssl } = await verifyServerAndIsolation(conn, DDL_ACCOUNT, plan.ddlGrants);
      const [lockRow] = await conn.query('SELECT GET_LOCK(?, 0) AS acquired', [LOCK_KEY]);
      check(Number(lockRow.acquired) === 1, 'CONCORRENCIA');
      locked = true;

      const existingTables = await conn.query('SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()');
      check(existingTables.length === 0, 'SCHEMA_NAO_VAZIO');

      await conn.query(`
        CREATE TABLE \`_prisma_migrations\` (
          \`id\` VARCHAR(36) NOT NULL,
          \`checksum\` VARCHAR(64) NOT NULL,
          \`finished_at\` DATETIME(3) NULL,
          \`migration_name\` VARCHAR(255) NOT NULL,
          \`logs\` TEXT NULL,
          \`rolled_back_at\` DATETIME(3) NULL,
          \`started_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
          \`applied_steps_count\` INTEGER UNSIGNED NOT NULL DEFAULT 0,
          PRIMARY KEY (\`id\`)
        ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
      `);

      for (const mig of plan.migrations.files) {
        const migId = randomUUID();
        await conn.query(
          'INSERT INTO `_prisma_migrations` (`id`, `checksum`, `migration_name`, `applied_steps_count`) VALUES (?, ?, ?, 0)',
          [migId, mig.sha256, mig.name]
        );
        let applied = 0;
        for (const stmt of mig.statements) {
          await conn.query(stmt);
          applied++;
        }
        await conn.query(
          'UPDATE `_prisma_migrations` SET `finished_at` = NOW(3), `applied_steps_count` = ? WHERE `id` = ?',
          [applied, migId]
        );
      }

      const adapter = { $queryRaw: (strings) => conn.query(strings[0]) };
      const structureDigest = await hmlStructureDigest(adapter);
      check(structureDigest === EXPECTED_STRUCTURE, 'ESTRUTURA_DEPOIS');
      const trig = await readTriggersFingerprint(conn);
      check(trig.count === 38 && trig.digest === EXPECTED_AFTER_TRIGGERS &&
        trig.definers.length === 1 && trig.definers[0] === `${DDL_ACCOUNT}@${TARGET_HOST}`, 'TRIGGERS_DEPOIS');

      const entry = {
        mode,
        ticket: approval.ticket,
        timestampUtc: new Date().toISOString(),
        ssl,
        migrationsApplied: plan.migrations.files.length,
        structureDigest,
        triggersCount: trig.count,
        triggersDigest: trig.digest,
        triggerDefiners: trig.definers,
      };
      if (environment.SEAF_3306_TEST_V21_LOG_FILE) {
        appendFileSync(environment.SEAF_3306_TEST_V21_LOG_FILE, `${json(entry)}\n`, 'utf8');
      }
      return entry;
    } finally {
      if (locked) await conn.query('SELECT RELEASE_LOCK(?)', [LOCK_KEY]).catch(() => {});
      await conn.end();
    }
  }

  if (mode === 'Verificar') {
    const conn = await mariadb.createConnection(buildTlsOptions(environment.SEAF_3306_TEST_V21_RUN_URL, RUNTIME_ACCOUNT, environment));
    try {
      const { ssl, visibleSchemas } = await verifyServerAndIsolation(conn, RUNTIME_ACCOUNT, plan.runtimeGrants);
      const adapter = { $queryRaw: (strings) => conn.query(strings[0]) };
      const structureDigest = await hmlStructureDigest(adapter);
      check(structureDigest === EXPECTED_STRUCTURE, 'ESTRUTURA');
      const trig = await readTriggersFingerprint(conn);
      check(trig.count === 38 && trig.hasUpdateGuard && trig.hasDeleteGuard, 'TRIGGERS');
      const [{ migCnt }] = await conn.query('SELECT COUNT(*) AS migCnt FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL');
      check(Number(migCnt) === 21, 'HISTORICO');
      const [{ userCnt }] = await conn.query('SELECT COUNT(*) AS userCnt FROM users');
      const [{ taskCnt }] = await conn.query('SELECT COUNT(*) AS taskCnt FROM tasks');
      const [{ auditCnt }] = await conn.query('SELECT COUNT(*) AS auditCnt FROM audit_events');
      check(Number(userCnt) === 0 && Number(taskCnt) === 0 && Number(auditCnt) === 0, 'DADOS_NAO_VAZIOS');

      // Append-only proof rolled back cleanly
      const probeId = randomUUID();
      let insertAccepted = false, updateBlocked = false, deleteBlocked = false;
      await conn.beginTransaction();
      try {
        await conn.query(
          `INSERT INTO audit_events (id, actorId, entityType, entityId, action, beforeJson, afterJson, reason, correlationId, createdAt)
           VALUES (?, NULL, 'SYSTEM_PROBE', ?, 'S07_TEST_V21_PROOF', NULL, '{}', 'Prova S07 revertida por ROLLBACK', ?, NOW(3))`,
          [probeId, probeId, randomUUID()]
        );
        insertAccepted = true;
        try { await conn.query("UPDATE audit_events SET reason = 'tamper' WHERE id = ?", [probeId]); }
        catch (err) { if (err?.sqlState === '45000') updateBlocked = true; }
        try { await conn.query('DELETE FROM audit_events WHERE id = ?', [probeId]); }
        catch (err) { if (err?.sqlState === '45000') deleteBlocked = true; }
      } finally {
        await conn.rollback();
      }
      const [{ rem }] = await conn.query('SELECT COUNT(*) AS rem FROM audit_events WHERE id = ?', [probeId]);
      const rollbackVerified = Number(rem) === 0;
      check(insertAccepted && updateBlocked && deleteBlocked && rollbackVerified, 'PROVA_AUDITORIA');

      return {
        mode,
        status: 'verificado',
        ssl,
        visibleSchemas,
        migrationsCount: Number(migCnt),
        structureDigest,
        triggersCount: trig.count,
        triggersDigest: trig.digest,
        zeroRealDataVerified: true,
        proof: { insertAccepted, updateBlocked, deleteBlocked, rollbackVerified },
      };
    } finally {
      await conn.end();
    }
  }

  throw new MigrationError('MODO_INVALIDO');
}

if (process.argv[1] && pathToFileURL(fileURLToPath(import.meta.url)).href === pathToFileURL(process.argv[1]).href) {
  const mode = process.argv[2] ?? 'Planejar';
  runTestV21Provision(mode)
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((err) => {
      console.error(`TEST_V21_3306: ${err instanceof MigrationError ? err.code : 'FALHA_OPERACIONAL'}`);
      process.exitCode = 1;
    });
}
