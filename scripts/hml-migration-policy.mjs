import { createHash, createPublicKey, randomUUID, verify } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { HML_DATABASE, HML_TEST_DATABASE, assertHmlServer } from '../backend/src/config/hml.js';
import { buildDatabaseConnection, parseDatabaseUrl } from '../backend/src/infrastructure/database/connection-policy.js';
import { hmlStructureDigest } from '../backend/src/infrastructure/database/hml-schema.js';

export const VERSION = '1.0.0';
export const HOST = '127.0.0.1';
export const PORT = 3307;
export const CONNECTOR = 'mariadb@3.5.4';
export const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
export class MigrationError extends Error {
  constructor(code) { super(code); this.code = code; }
}
const requireCheck = (ok, code) => { if (!ok) throw new MigrationError(code); };
const approvedRecords = new WeakSet();
const sha = (text) => typeof text === 'string' && /^[0-9a-f]{64}$/.test(text);

export function accountFor(database) {
  requireCheck([HML_DATABASE, HML_TEST_DATABASE].includes(database), 'DESTINO');
  return database === HML_TEST_DATABASE ? 'seaf_hml_ddl_test' : 'seaf_hml_ddl_app';
}

export function connectionOptions(url, database, environment) {
  const account = accountFor(database);
  const info = parseDatabaseUrl(url);
  const uri = new URL(url);
  requireCheck(info.host === HOST && uri.port === String(PORT) && info.port === PORT &&
    info.database === database && info.user === account && info.password && environment.DB_TRANSPORT === 'tls', 'DESTINO_TLS');
  return { ...buildDatabaseConnection(url, environment), multipleStatements: false, connectTimeout: 5000,
    socketTimeout: 60_000, trace: false, debug: false, debugLen: 0, localInfile: false };
}

// The input is accepted only after its raw bytes match the pinned SHA-256.
export function statementsFor(text) {
  const list = [];
  let pending = [];
  let compound = false;
  let trigger = false;
  for (const line of text.split(/\r?\n/)) {
    const sql = line.trim();
    if (!sql || sql.startsWith('--')) continue;
    if (!pending.length) {
      requireCheck(/^(CREATE (TABLE|TRIGGER)|ALTER TABLE|DROP TRIGGER|RENAME TABLE|INSERT INTO)\s/i.test(sql), 'INSTRUCAO');
      trigger = /^CREATE TRIGGER\s/i.test(sql);
    }
    pending.push(line);
    if (trigger && /^BEGIN$/i.test(sql)) compound = true;
    if (compound ? /^END;$/i.test(sql) : sql.endsWith(';')) {
      list.push(pending.join('\n'));
      pending = [];
      compound = false;
    }
  }
  requireCheck(!pending.length && list.length > 0, 'LIMITES_SQL');
  return list;
}

export function readPlan(manifest, directory) {
  const names = readdirSync(directory, { withFileTypes: true }).filter(item => item.isDirectory()).map(item => item.name).sort();
  requireCheck(manifest.length === 14 && names.length === 14 && manifest.every(({ name, sha256 }, i) =>
    name === names[i] && /^\d{14}_[a-z0-9_]+$/.test(name) && sha(sha256)), 'ORDEM');
  return manifest.map(({ name, sha256 }) => {
    const bytes = readFileSync(new URL(`${name}/migration.sql`, directory));
    requireCheck(hash(bytes) === sha256, 'HASH');
    return { name, sha256, statements: statementsFor(bytes.toString('utf8')) };
  });
}

export function verifyApproval(envelope, trust, context, now = Date.now()) {
  requireCheck(envelope && trust.technical && trust.operational, 'APROVACAO_PENDENTE');
  const payload = Buffer.from(envelope.payload, 'base64');
  const keys = ['technical', 'operational'].map(role => createPublicKey(trust[role]));
  const [tech, ops] = keys.map(key => key.export({type:'spki', format:'der'}));
  requireCheck(keys.every(key => key.asymmetricKeyType === 'ed25519') && !tech.equals(ops), 'AUTORIDADES');
  requireCheck(['technical', 'operational'].every((role, i) =>
    verify(null, payload, keys[i], Buffer.from(envelope[role], 'base64'))), 'ASSINATURAS');
  const record = JSON.parse(payload.toString('utf8'));
  const from = Date.parse(record.from);
  const until = Date.parse(record.until);
  requireCheck(/^[a-zA-Z0-9._-]{1,80}$/.test(record.ticket) && now >= from && now < until &&
    until - from <= 8 * 3600_000 && Object.entries(context).every(([key, value]) => record[key] === value) &&
    sha(record.structure) && sha(record.triggers) && Array.isArray(record.grants) && record.grants.length > 0 &&
    ['tlsEvidence', 'recoveryEvidence', 'operator', 'technicalApprover', 'operationalApprover'].every(key =>
      typeof record[key] === 'string' && record[key].trim().length > 0) &&
    (context.database === HML_TEST_DATABASE || sha(record.testAcceptance)), 'ESCOPO_APROVACAO');
  Object.freeze(record.grants);
  Object.freeze(record);
  approvedRecords.add(record);
  return record;
}

export function verifyGrants(rows, database, signedGrants) {
  const schema = database.replaceAll('_', '\\_');
  const allowed = new Set(['CREATE','ALTER','DROP','TRIGGER','SELECT','INSERT','UPDATE']);
  const current = [];
  let requireTls = false;
  for (const row of rows) {
    const grant = String(Object.values(row)[0]);
    const match = /^GRANT ([A-Z ,]+) ON ([^ ]+) TO /i.exec(grant);
    requireCheck(match && !/WITH GRANT OPTION|PROXY/i.test(grant), 'PRIVILEGIOS');
    if (/\bREQUIRE SSL\s*$/i.test(grant)) requireTls = true;
    const [, privileges, identifier] = match;
    if (privileges === 'USAGE' && identifier === '*.*') continue;
    const scope = identifier.replaceAll('`', '').replaceAll('\\\\', '\\');
    const [db, table, ...rest] = scope.split('.');
    const grants = privileges.split(',').map(item => item.trim()).sort();
    requireCheck(!rest.length && grants.every(privilege => allowed.has(privilege)) &&
      (table === '*' ? db === schema && !grants.includes('DROP') : db === database && /^[a-z0-9_]+$/.test(table)) &&
      (!grants.includes('DROP') || ['auth_challenges', 'mfa_credentials'].includes(table)), 'PRIVILEGIOS');
    current.push(grants.join(',') + ' ON ' + scope);
  }
  requireCheck(requireTls && JSON.stringify(current.sort()) === JSON.stringify([...signedGrants].sort()), 'PRIVILEGIOS_TLS');
}

export async function verifySession(connection, database) {
  const [server] = await connection.query(`SELECT DATABASE() AS db, CURRENT_USER() AS principal, @@port AS port,
    @@server_id AS instanceId, @@bind_address AS bindAddress, @@datadir AS dataDirectory,
    VERSION() AS version, @@log_bin AS binlog, CONNECTION_ID() AS connectionId`);
  try { assertHmlServer(server); } catch { throw new MigrationError('IDENTIDADE'); }
  requireCheck(server.db === database && server.principal === accountFor(database) + '@' + HOST &&
    server.version === '10.11.16-MariaDB' && Number(server.binlog) === 0, 'IDENTIDADE');
  const status = await connection.query("SHOW SESSION STATUS WHERE Variable_name IN ('Ssl_cipher', 'Ssl_version')");
  requireCheck(status.some(row => row.Variable_name === 'Ssl_cipher' && row.Value) &&
    status.some(row => row.Variable_name === 'Ssl_version' && ['TLSv1.2','TLSv1.3'].includes(row.Value)), 'SESSAO_TLS');
  return server.connectionId;
}

const historyTable = '_prisma_migrations';

export function verifyHistory(rows, plan, complete = false) {
  requireCheck(rows.length === (complete ? plan.length : 0), 'HISTORICO');
  requireCheck(rows.every((row, i) => row.migration_name === plan[i].name && row.checksum === plan[i].sha256 &&
    row.finished_at && !row.rolled_back_at && Number(row.applied_steps_count) === plan[i].statements.length), 'HISTORICO');
}

async function history(connection) {
  const items = await connection.query("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()");
  if (!items.some(item => item.name === historyTable)) {
    requireCheck(!items.length, 'HISTORICO');
    return { exists: false, rows: [] };
  }
  return { exists: true, rows: await connection.query("SELECT migration_name, checksum, started_at, finished_at, rolled_back_at, applied_steps_count FROM _prisma_migrations ORDER BY started_at, migration_name") };
}

export async function acquireMigrationLock(connection, database) {
  accountFor(database);
  const key = 'fluxo-hml-3307-sdd-hml-00';
  const [result] = await connection.query('SELECT GET_LOCK(?, 0) AS acquired', [key]);
  requireCheck(Number(result.acquired) === 1, 'CONCORRENCIA');
  return key;
}

export async function readStructureFingerprints(connection, database) {
  const [schema] = await connection.query(`SELECT DEFAULT_CHARACTER_SET_NAME AS charset, DEFAULT_COLLATION_NAME AS collation
    FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=DATABASE()`);
  requireCheck(schema?.charset === 'utf8mb4' && schema.collation === 'utf8mb4_unicode_ci', 'COLLATION');
  const digest = await hmlStructureDigest({ $queryRaw: (strings) => connection.query(strings[0]) });
  const triggers = await connection.query(`SELECT TRIGGER_NAME, EVENT_MANIPULATION, EVENT_OBJECT_TABLE, ACTION_ORDER,
    ACTION_TIMING, ACTION_STATEMENT, SQL_MODE, DEFINER FROM information_schema.TRIGGERS
    WHERE TRIGGER_SCHEMA=DATABASE() ORDER BY TRIGGER_NAME`);
  requireCheck(triggers.length && triggers.every(row => row.DEFINER === accountFor(database) + '@' + HOST), 'DEFINIDOR');
  const triggerPayload = triggers.map(({ DEFINER: _definer, ...definition }) => definition);
  return { structure: digest, triggers: hash(JSON.stringify(triggerPayload, (_key,value) =>
    typeof value === 'bigint' ? String(value) : value)) };
}

async function verifyStructure(connection, database, approval) {
  const observed = await readStructureFingerprints(connection, database);
  requireCheck(observed.structure === approval.structure, 'ESTRUTURA');
  requireCheck(observed.triggers === approval.triggers, 'TRIGGERS');
}

export async function runDatabaseMigration({ connection, database, plan, approval, mode, audit }) {
  requireCheck(approvedRecords.has(approval) && approval.database === database && approval.mode === mode &&
    Date.now() < Date.parse(approval.until), 'APROVACAO_PENDENTE');
  const identity = await verifySession(connection, database);
  const schemas = (await connection.query('SHOW DATABASES')).map(row => Object.values(row)[0]);
  requireCheck(schemas.includes(database) &&
    schemas.every(schema => [database, 'information_schema', 'performance_schema'].includes(schema)), 'ESCOPO_GRANTS');
  verifyGrants(await connection.query('SHOW GRANTS FOR CURRENT_USER'), database, approval.grants);
  if (mode === 'Diagnostico') {
    const observed = await history(connection);
    verifyHistory(observed.rows, plan, observed.exists);
    return { migrations: observed.rows.length };
  }
  const lock = await acquireMigrationLock(connection, database);
  try {
    const checkSession = async () => {
      const [owner] = await connection.query('SELECT IS_USED_LOCK(?) AS id', [lock]);
      requireCheck(String(owner.id) === String(identity) && String(await verifySession(connection, database)) === String(identity), 'SESSAO_LOCK');
    };
    await checkSession();
    const initial = await history(connection);
    if (mode === 'Verificar') {
      verifyHistory(initial.rows, plan, true);
      await verifyStructure(connection, database, approval);
      return;
    }
    requireCheck(mode === 'Executar' && !initial.exists, 'HISTORICO');
    verifyHistory(initial.rows, plan);
    const checkWindow = () => requireCheck(Date.now() < Date.parse(approval.until), 'JANELA');
    checkWindow();
    audit({state:'history-start'});
    await connection.query(`CREATE TABLE _prisma_migrations (
      id VARCHAR(36) NOT NULL PRIMARY KEY, checksum VARCHAR(64) NOT NULL, finished_at DATETIME(3),
      migration_name VARCHAR(255) NOT NULL, logs TEXT, rolled_back_at DATETIME(3),
      started_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), applied_steps_count INTEGER UNSIGNED NOT NULL DEFAULT 0
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    for (const [index, file] of plan.entries()) {
      await checkSession();
      checkWindow();
      const id = randomUUID();
      audit({state:'migration-start', name:file.name, sha256:file.sha256});
      await connection.query('INSERT INTO _prisma_migrations (id, migration_name, checksum) VALUES (?, ?, ?)', [id,file.name,file.sha256]);
      for (const [i, statement] of file.statements.entries()) {
        checkWindow();
        audit({state:'statement-start', name:file.name, step:i+1});
        await connection.query(statement);
        audit({state:'statement-ok', name:file.name, step:i+1});
      }
      if (index === plan.length - 1) await verifyStructure(connection, database, approval);
      checkWindow();
      const update = await connection.query('UPDATE _prisma_migrations SET finished_at=CURRENT_TIMESTAMP(3), applied_steps_count=? WHERE id=? AND finished_at IS NULL', [file.statements.length,id]);
      requireCheck(update.affectedRows === 1, 'HISTORICO_ESCRITA');
      audit({state:'migration-ok', name:file.name, sha256:file.sha256});
    }
    verifyHistory((await history(connection)).rows, plan, true);
  } finally {
    await connection.query('SELECT RELEASE_LOCK(?)', [lock]).catch(() => {});
  }
}
