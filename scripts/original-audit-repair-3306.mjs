import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import mariadb from 'mariadb';
import { buildDatabaseConnection, parseDatabaseUrl } from '../backend/src/infrastructure/database/connection-policy.js';
import { hmlStructureDigest } from '../backend/src/infrastructure/database/hml-schema.js';
import { hash, MigrationError, statementsFor } from './hml-migration-policy.mjs';

export const EXECUTOR_VERSION = 'A-3306-1.0.1';
export const TARGET_HOST = '127.0.0.1';
export const TARGET_PORT = 3306;
export const TARGET_SERVER_ID = 1;
export const TARGET_DATADIR = 'C:\\xampp\\mysql\\data\\';
export const TARGET_DATABASE = 'seaf_gestao_functional';
export const DEFINER_ACCOUNT = 'seaf_dev3306_audit_definer';
export const PROOF_ACCOUNT = 'seaf_functional_run';
export const TRIGGER_NAME = 'trg_audit_events_append_only_update';
export const SOURCE_MIGRATION = '20261111171000_add_integrity_constraints';
export const EXPECTED_TRIGGER_SQL_SHA256 = 'a3bc4e487d2be826ae9dbdee62b0b6880ee7a1f000af7cc7bec23b51e3cdcd4f';
export const EXPECTED_CA_SHA256 = '1449f7597be4a3581c70279b88449a397a287e9b425ab22b5c692a61790adc44';
export const EXPECTED_SQL_MODE = 'IGNORE_SPACE,STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';
export const EXPECTED_STRUCTURE = '64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b';
export const EXPECTED_BEFORE_TRIGGERS = '5ec53bef3f0bf6221cfca0640eaa6a4a1e293c104179568794fa8cd1507b804f';
export const EXPECTED_AFTER_TRIGGERS = '105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce';
export const EXPECTED_GRANTS = Object.freeze([
  `SELECT,TRIGGER ON ${TARGET_DATABASE.replaceAll('_', '\\_')}.*`,
]);
export const EXPECTED_RESIDUAL_GRANTS = Object.freeze([
  `TRIGGER ON ${TARGET_DATABASE}.audit_events`,
]);

const MIGRATION_NAMES_21 = Object.freeze([
  '20261111170000_init_persistence',
  '20261111171000_add_integrity_constraints',
  '20261112110000_calendar_history_guards',
  '20261112233000_auth_mfa_sessions',
  '20261113001000_retire_mfa_preserve_history',
  '20261113120000_running_clock_attachments',
  '20261117120000_add_user_task_preferences',
  '20261117200000_add_task_comments',
  '20261118140000_add_sigadoc_process_to_tasks',
  '20261122020000_add_task_chat_module',
  '20261123010000_add_chat_attachment_staging',
  '20261127120000_bind_password_recovery_to_verified_email',
  '20261127130000_secure_task_files',
  '20261127140000_session_inactivity',
  '20261203150000_task_links',
  '20261204130000_task_deliberations',
  '20261204131000_administrative_catalog',
  '20261204132000_task_process_binding',
  '20261204133000_task_diligences',
  '20261204134000_administrative_leaves',
  '20261204135000_task_administrative_manifestations',
]);

const LOCK_KEY = 'fluxo-original-3306-audit-repair';
const DEFAULT_APPROVAL_PATH = 'C:\\Projetos\\Fluxo-Backups-3306\\original-auditoria-3306-aprovacao.json';
const DEFAULT_CA_PATH = 'C:\\Projetos\\Fluxo-TLS-3306\\ca.pem';
const approvedRecords = new WeakSet();
const check = (ok, code) => { if (!ok) throw new MigrationError(code); };
const isHash = (v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const json = (v) => JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? String(x) : x));

export function loadMigrations21() {
  const migDir = new URL('../backend/prisma/migrations/', import.meta.url);
  const files = MIGRATION_NAMES_21.map((name) => {
    const bytes = readFileSync(new URL(`${name}/migration.sql`, migDir));
    const sha256 = hash(bytes);
    return Object.freeze({ name, sha256, statements: Object.freeze(statementsFor(bytes.toString('utf8'))) });
  });
  const manifestSha256 = hash(JSON.stringify(files.map(({ name, sha256 }) => ({ name, sha256 }))));
  return Object.freeze({ files: Object.freeze(files), manifestSha256 });
}

export function planOriginalAuditRepair(caPath = DEFAULT_CA_PATH) {
  const migrations = loadMigrations21();
  const baseline2 = migrations.files.find((m) => m.name === SOURCE_MIGRATION);
  check(Boolean(baseline2), 'BASELINE_AUSENTE');
  const triggerSql = baseline2.statements.find((sql) => sql.startsWith(`CREATE TRIGGER \`${TRIGGER_NAME}\``));
  check(Boolean(triggerSql), 'TRIGGER_SQL_AUSENTE');
  const triggerSqlNormalized = `${triggerSql.replace(/\r\n/g, '\n')}\n`;
  const triggerSqlSha256 = hash(Buffer.from(triggerSqlNormalized, 'utf8'));
  check(triggerSqlSha256 === EXPECTED_TRIGGER_SQL_SHA256, 'HASH_TRIGGER_SQL');

  const executorSha256 = hash(readFileSync(new URL(import.meta.url)));
  const caSha256 = existsSync(caPath) ? hash(readFileSync(caPath)) : null;
  if (caSha256 !== null) check(caSha256 === EXPECTED_CA_SHA256, 'HASH_CA');

  const context = Object.freeze({
    executorVersion: EXECUTOR_VERSION,
    database: TARGET_DATABASE,
    host: TARGET_HOST,
    port: TARGET_PORT,
    serverId: TARGET_SERVER_ID,
    dataDirectory: TARGET_DATADIR,
    account: DEFINER_ACCOUNT,
    proofAccount: PROOF_ACCOUNT,
    trigger: TRIGGER_NAME,
    sourceMigration: SOURCE_MIGRATION,
    migrationsCount: MIGRATION_NAMES_21.length,
    manifestSha256: migrations.manifestSha256,
    triggerSqlSha256,
    executorSha256,
    caSha256: EXPECTED_CA_SHA256,
    structure: EXPECTED_STRUCTURE,
    beforeTriggers: EXPECTED_BEFORE_TRIGGERS,
    afterTriggers: EXPECTED_AFTER_TRIGGERS,
    sqlMode: EXPECTED_SQL_MODE,
  });
  return Object.freeze({ context, migrations, triggerSql, grants: EXPECTED_GRANTS, residualGrants: EXPECTED_RESIDUAL_GRANTS });
}

export function reviewOriginalAuditApproval(record, plan, now = Date.now()) {
  const from = Date.parse(record?.from);
  const until = Date.parse(record?.until);
  const requiredFields = ['ticket', 'operator', 'tlsEvidence', 'recoveryEvidence', 'quiescenceEvidence', 'backupPath', 'backupSha256'];
  check(record?.status === 'aprovado' &&
    record?.dba?.decision === 'aprovado' && record?.operation?.decision === 'aprovado' &&
    /^[a-z0-9._-]{1,80}$/i.test(record.ticket ?? '') &&
    requiredFields.every((k) => typeof record[k] === 'string' && record[k].trim().length > 0) &&
    isHash(record.backupSha256) &&
    Object.entries(plan.context).every(([k, v]) => record[k] === v) &&
    json(record.grants) === json(plan.grants), 'APROVACAO_PENDENTE');
  check(Number.isFinite(from) && Number.isFinite(until) && from <= now && now < until && until - from <= 8 * 3600_000, 'JANELA');
  const approval = Object.freeze({
    ticket: record.ticket,
    backupPath: record.backupPath,
    backupSha256: record.backupSha256,
    context: plan.context,
    from,
    until,
  });
  approvedRecords.add(approval);
  return approval;
}

function buildTlsOptions(url, expectedUser, environment) {
  const info = parseDatabaseUrl(url);
  const uri = new URL(url);
  check(info.host === TARGET_HOST && Number(uri.port || 3306) === TARGET_PORT && info.port === TARGET_PORT &&
    info.database === TARGET_DATABASE && info.user === expectedUser && Boolean(info.password) &&
    environment.DB_TRANSPORT === 'tls', 'DESTINO_TLS');
  const caPath = environment.DB_TLS_CA_FILE;
  check(Boolean(caPath) && existsSync(caPath) && hash(readFileSync(caPath)) === EXPECTED_CA_SHA256, 'HASH_CA');
  return {
    ...buildDatabaseConnection(url, environment),
    initSql: `SET SESSION sql_mode = '${EXPECTED_SQL_MODE}'`,
    multipleStatements: false,
    connectTimeout: 5000,
    socketTimeout: 60_000,
    trace: false,
    debug: false,
    debugLen: 0,
    localInfile: false,
  };
}

async function verifyServerAndTls(connection, expectedUser) {
  const [srv] = await connection.query(`SELECT DATABASE() AS db, CURRENT_USER() AS principal, @@port AS port,
    @@server_id AS serverId, @@datadir AS dataDirectory, VERSION() AS version,
    @@session.sql_mode AS sqlMode, CONNECTION_ID() AS connectionId`);
  const normDir = String(srv.dataDirectory ?? '').replace(/\//g, '\\').toLowerCase();
  check(srv.db === TARGET_DATABASE && srv.principal === `${expectedUser}@${TARGET_HOST}` &&
    Number(srv.port) === TARGET_PORT && Number(srv.serverId) === TARGET_SERVER_ID &&
    normDir === TARGET_DATADIR.toLowerCase() && srv.version === '10.11.16-MariaDB' &&
    srv.sqlMode === EXPECTED_SQL_MODE, 'IDENTIDADE');
  const status = await connection.query("SHOW SESSION STATUS WHERE Variable_name IN ('Ssl_cipher','Ssl_version')");
  const ssl = Object.fromEntries(status.map((r) => [r.Variable_name, r.Value]));
  check(Boolean(ssl.Ssl_cipher) && /^TLSv1\.[23]$/.test(ssl.Ssl_version ?? ''), 'SESSAO_TLS');
  return { connectionId: Number(srv.connectionId), ssl };
}

async function readTriggersFingerprint(connection) {
  const rows = await connection.query(`SELECT TRIGGER_NAME, EVENT_MANIPULATION, EVENT_OBJECT_TABLE, ACTION_ORDER,
    ACTION_TIMING, ACTION_STATEMENT, SQL_MODE, DEFINER FROM information_schema.TRIGGERS
    WHERE TRIGGER_SCHEMA = DATABASE() ORDER BY TRIGGER_NAME`);
  const payload = rows.map(({ DEFINER: _d, ...def }) => def);
  return {
    count: rows.length,
    digest: hash(json(payload)),
    hasUpdateGuard: rows.some((r) => r.TRIGGER_NAME === TRIGGER_NAME),
    hasDeleteGuard: rows.some((r) => r.TRIGGER_NAME === 'trg_audit_events_append_only_delete'),
    definerOfUpdateGuard: rows.find((r) => r.TRIGGER_NAME === TRIGGER_NAME)?.DEFINER ?? null,
  };
}

async function verifyHistory21(connection, plan) {
  const rows = await connection.query(
    `SELECT migration_name, checksum, finished_at, rolled_back_at, applied_steps_count
     FROM _prisma_migrations ORDER BY migration_name`
  );
  check(rows.length === plan.migrations.files.length, 'HISTORICO_QUANTIDADE');
  const byName = new Map(rows.map((r) => [r.migration_name, r]));
  for (const m of plan.migrations.files) {
    const r = byName.get(m.name);
    check(Boolean(r) && r.checksum === m.sha256 && Boolean(r.finished_at) && !r.rolled_back_at, 'HISTORICO_CHECKSUM');
  }
  return rows.length;
}

async function readAuditState(connection) {
  const rows = await connection.query(
    `SELECT id, actorId, entityType, entityId, action, beforeJson, afterJson, reason, correlationId, createdAt
     FROM audit_events ORDER BY createdAt, id`
  );
  return { count: rows.length, digest: hash(json(rows)) };
}

async function verifyZeroOrphans(connection) {
  const rows = await connection.query(`
    SELECT CONSTRAINT_NAME, TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME, ORDINAL_POSITION
    FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL
    ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION
  `);
  const byFk = new Map();
  for (const r of rows) {
    const k = `${r.TABLE_NAME}.${r.CONSTRAINT_NAME}`;
    if (!byFk.has(k)) byFk.set(k, { table: r.TABLE_NAME, refTable: r.REFERENCED_TABLE_NAME, cols: [] });
    byFk.get(k).cols.push([r.COLUMN_NAME, r.REFERENCED_COLUMN_NAME]);
  }
  let totalOrphans = 0;
  for (const fk of byFk.values()) {
    const onClause = fk.cols.map(([c, rc]) => `c.\`${c}\` = p.\`${rc}\``).join(' AND ');
    const notNullClause = fk.cols.map(([c]) => `c.\`${c}\` IS NOT NULL`).join(' AND ');
    const isNullParent = `p.\`${fk.cols[0][1]}\` IS NULL`;
    const [{ orphans }] = await connection.query(
      `SELECT COUNT(*) AS orphans FROM \`${fk.table}\` c
       LEFT JOIN \`${fk.refTable}\` p ON ${onClause}
       WHERE ${notNullClause} AND ${isNullParent}`
    );
    totalOrphans += Number(orphans);
  }
  check(totalOrphans === 0, 'INTEGRIDADE_ORFAOS');
  return { fkChecks: byFk.size, totalOrphans };
}

async function verifyDefinerGrants(connection, expectedGrants) {
  const rows = await connection.query('SHOW GRANTS FOR CURRENT_USER()');
  const current = [];
  let requireSsl = false;
  for (const row of rows) {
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
}

function readVerifiedFile(filePath, expectedSha256) {
  check(existsSync(filePath) && !lstatSync(filePath).isSymbolicLink(), 'ARQUIVO_INVALIDO');
  const real = realpathSync(filePath);
  const bytes = readFileSync(real);
  if (expectedSha256) check(hash(bytes) === expectedSha256, 'BACKUP_HASH');
  return bytes;
}

export async function runOriginalAuditRepair(mode, environment = process.env) {
  const plan = planOriginalAuditRepair(environment.DB_TLS_CA_FILE || DEFAULT_CA_PATH);
  if (mode === 'Planejar') {
    return { mode, status: 'planejado', context: plan.context, grants: plan.grants, residualGrants: plan.residualGrants };
  }

  if (mode === 'Aplicar') {
    const approvalPath = environment.SEAF_3306_AUDIT_APPROVAL_FILE || DEFAULT_APPROVAL_PATH;
    const approvalBytes = readVerifiedFile(approvalPath);
    const approval = reviewOriginalAuditApproval(JSON.parse(approvalBytes.toString('utf8')), plan);
    readVerifiedFile(approval.backupPath, approval.backupSha256);

    const url = environment.SEAF_3306_AUDIT_DEFINER_URL;
    const opts = buildTlsOptions(url, DEFINER_ACCOUNT, environment);
    const conn = await mariadb.createConnection(opts);
    let locked = false;
    try {
      const { connectionId, ssl } = await verifyServerAndTls(conn, DEFINER_ACCOUNT);
      await verifyDefinerGrants(conn, plan.grants);
      const schemas = (await conn.query('SHOW DATABASES')).map((r) => Object.values(r)[0]);
      check(schemas.includes(TARGET_DATABASE) && schemas.every((s) => [TARGET_DATABASE, 'information_schema', 'performance_schema'].includes(s)), 'ESCOPO_GRANTS');

      const [lockRow] = await conn.query('SELECT GET_LOCK(?, 0) AS acquired', [LOCK_KEY]);
      check(Number(lockRow.acquired) === 1, 'CONCORRENCIA');
      locked = true;

      const [{ others }] = await conn.query(
        `SELECT COUNT(*) AS others FROM information_schema.PROCESSLIST
         WHERE ID <> ? AND COMMAND <> 'Daemon' AND DB = ?`,
        [connectionId, TARGET_DATABASE]
      );
      check(Number(others) === 0, 'SESSOES_CONCORRENTES');

      await verifyHistory21(conn, plan);
      const adapter = { $queryRaw: (strings) => conn.query(strings[0]) };
      const structBefore = await hmlStructureDigest(adapter);
      check(structBefore === EXPECTED_STRUCTURE, 'ESTRUTURA_ANTES');
      const trigBefore = await readTriggersFingerprint(conn);
      check(trigBefore.count === 37 && !trigBefore.hasUpdateGuard && trigBefore.hasDeleteGuard &&
        trigBefore.digest === EXPECTED_BEFORE_TRIGGERS, 'TRIGGERS_ANTES');
      const auditBefore = await readAuditState(conn);

      await conn.query(plan.triggerSql);

      const migrationsAfter = await verifyHistory21(conn, plan);
      const structAfter = await hmlStructureDigest(adapter);
      check(structAfter === EXPECTED_STRUCTURE, 'ESTRUTURA_DEPOIS');
      const trigAfter = await readTriggersFingerprint(conn);
      check(trigAfter.count === 38 && trigAfter.hasUpdateGuard && trigAfter.hasDeleteGuard &&
        trigAfter.digest === EXPECTED_AFTER_TRIGGERS, 'TRIGGERS_DEPOIS');
      const auditAfter = await readAuditState(conn);
      check(auditAfter.count === auditBefore.count && auditAfter.digest === auditBefore.digest, 'AUDITORIA_ALTERADA');
      const orphans = await verifyZeroOrphans(conn);

      const entry = {
        mode,
        ticket: approval.ticket,
        timestampUtc: new Date().toISOString(),
        ssl,
        migrationsAfter,
        structureDigest: structAfter,
        triggersBefore: trigBefore.count,
        triggersAfter: trigAfter.count,
        triggersDigestAfter: trigAfter.digest,
        auditCount: auditAfter.count,
        auditDigest: auditAfter.digest,
        orphans,
      };
      if (environment.SEAF_3306_AUDIT_LOG_FILE) {
        appendFileSync(environment.SEAF_3306_AUDIT_LOG_FILE, `${json(entry)}\n`, 'utf8');
      }
      return entry;
    } finally {
      if (locked) await conn.query('SELECT RELEASE_LOCK(?)', [LOCK_KEY]).catch(() => {});
      await conn.end();
    }
  }

  if (mode === 'Verificar') {
    const url = environment.DATABASE_URL;
    const opts = buildTlsOptions(url, PROOF_ACCOUNT, environment);
    const conn = await mariadb.createConnection(opts);
    try {
      const { ssl } = await verifyServerAndTls(conn, PROOF_ACCOUNT);
      const migrationsCount = await verifyHistory21(conn, plan);
      const adapter = { $queryRaw: (strings) => conn.query(strings[0]) };
      const structureDigest = await hmlStructureDigest(adapter);
      check(structureDigest === EXPECTED_STRUCTURE, 'ESTRUTURA');
      const trig = await readTriggersFingerprint(conn);
      check(trig.count === 38 && trig.hasUpdateGuard && trig.hasDeleteGuard, 'TRIGGERS');
      const auditBefore = await readAuditState(conn);
      const orphans = await verifyZeroOrphans(conn);

      // Runtime append-only proof inside explicit transaction rolled back completely
      const probeId = randomUUID();
      let insertAccepted = false;
      let updateBlocked = false;
      let deleteBlocked = false;
      await conn.beginTransaction();
      try {
        await conn.query(
          `INSERT INTO audit_events (id, actorId, entityType, entityId, action, beforeJson, afterJson, reason, correlationId, createdAt)
           VALUES (?, NULL, 'SYSTEM_PROBE', ?, 'S07_APPEND_ONLY_PROOF', NULL, ?, 'Prova funcional S07 revertida por ROLLBACK', ?, NOW(3))`,
          [probeId, probeId, JSON.stringify({ proof: true }), randomUUID()]
        );
        insertAccepted = true;
        try {
          await conn.query("UPDATE audit_events SET reason = 'tamper' WHERE id = ?", [probeId]);
        } catch (err) {
          if (err?.sqlState === '45000' && /Audit events are append-only/i.test(err?.message ?? '')) updateBlocked = true;
        }
        try {
          await conn.query('DELETE FROM audit_events WHERE id = ?', [probeId]);
        } catch (err) {
          if (err?.sqlState === '45000' && /Audit events are append-only/i.test(err?.message ?? '')) deleteBlocked = true;
        }
      } finally {
        await conn.rollback();
      }
      const [{ probeRemaining }] = await conn.query('SELECT COUNT(*) AS probeRemaining FROM audit_events WHERE id = ?', [probeId]);
      const auditAfter = await readAuditState(conn);
      const rollbackVerified = Number(probeRemaining) === 0 && auditAfter.count === auditBefore.count && auditAfter.digest === auditBefore.digest;
      check(insertAccepted && updateBlocked && deleteBlocked && rollbackVerified, 'PROVA_AUDITORIA');

      return {
        mode,
        status: 'verificado',
        ssl,
        migrationsCount,
        structureDigest,
        triggersCount: trig.count,
        triggersDigest: trig.digest,
        auditCount: auditAfter.count,
        auditDigest: auditAfter.digest,
        orphans,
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
  runOriginalAuditRepair(mode)
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((err) => {
      console.error(`AUDIT_3306: ${err instanceof MigrationError ? err.code : 'FALHA_OPERACIONAL'}`);
      process.exitCode = 1;
    });
}
