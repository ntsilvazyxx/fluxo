import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import mariadb from 'mariadb';
import { assertHmlServer, HML_DB_DIRECTORY, HML_DB_SERVER_ID } from '../backend/src/config/hml.js';
import { buildDatabaseConnection, parseDatabaseUrl } from '../backend/src/infrastructure/database/connection-policy.js';
import { hmlStructureDigest } from '../backend/src/infrastructure/database/hml-schema.js';
import { loadBlock02Plan } from './hml-block02-plan.mjs';
import { check, isHash, loadIncrementalPlan } from './hml-incremental-plan.mjs';
import { CONNECTOR, hash, HOST, MigrationError, PORT, statementsFor, verifyGrants, verifyHistory } from './hml-migration-policy.mjs';

const database = 'seaf_hml_ref_block02';
const account = 'seaf_hml_audit_definer';
const proofAccount = 'seaf_hml_ref_app_v2';
const trigger = 'trg_audit_events_append_only_update';
const migration = '20261207120000_restore_audit_update_guard';
const migrationSha256 = '0d8524e6a9a5043d5d535f88f63fdb8dec6a5bb4ce6cbbd594cd86ebc394da2c';
const grants = Object.freeze([
  `INSERT,UPDATE ON ${database}._prisma_migrations`,
  `SELECT,TRIGGER ON ${database.replaceAll('_', '\\_')}.*`,
]);
const expectedStructure = '64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b';
const beforeTriggers = '5ec53bef3f0bf6221cfca0640eaa6a4a1e293c104179568794fa8cd1507b804f';
const afterTriggers = '105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce';
const approvalUrl = new URL('../.artifacts/hml-mariadb/tls-staging/bloco02-auditoria-aprovacao.json', import.meta.url);
const backupUrl = new URL('../.artifacts/hml-mariadb/tls-staging/bloco02-auditoria-pre-reparo.sql', import.meta.url);
const lockKey = 'fluxo-hml-3307-sdd-hml-00';
const approved = new WeakSet();
const json = (value) => JSON.stringify(value, (_key, item) => typeof item === 'bigint' ? String(item) : item);

export function planAuditRepair() {
  const initial = loadIncrementalPlan();
  const block = loadBlock02Plan();
  const bytes = readFileSync(new URL(`../backend/prisma/hml-candidates/${migration}/migration.sql`, import.meta.url));
  check(hash(bytes) === migrationSha256, 'HASH_CORRECAO');
  const statements = statementsFor(bytes.toString('utf8'));
  const original = initial.files.find(({ name }) => name === '20261111171000_add_integrity_constraints')
    .statements.find((sql) => sql.startsWith(`CREATE TRIGGER \`${trigger}\``));
  check(statements.length === 1 && statements[0] === original, 'INSTRUCAO_CORRECAO');
  const executorSha256 = hash(readFileSync(new URL(import.meta.url)));
  const bundleSha256 = hash([
    executorSha256, initial.manifestSha256, block.manifestSha256, migrationSha256,
    ...['hml-block02-plan.mjs', 'hml-incremental-plan.mjs', 'hml-migration-policy.mjs',
      '../backend/src/config/hml.js', '../backend/src/infrastructure/database/connection-policy.js',
      '../backend/src/infrastructure/database/hml-schema.js', '../package-lock.json']
      .map((name) => hash(readFileSync(new URL(name, import.meta.url)))),
  ].join('\n'));
  const prefix = Object.freeze([...initial.files, ...block.files].map(({ name, sha256, statements }) =>
    Object.freeze({ name, sha256, statements: Object.freeze([...statements]) })));
  const context = Object.freeze({
    database, account, proofAccount, connector: CONNECTOR, host: HOST, port: PORT, serverId: HML_DB_SERVER_ID,
    dataDirectory: HML_DB_DIRECTORY, migration, migrationSha256, executorSha256, bundleSha256,
    structure: expectedStructure, beforeTriggers, afterTriggers, manifests: block.manifestSha256,
  });
  return Object.freeze({ context, prefix, statements: Object.freeze(statements), grants });
}

export function reviewAuditApproval(record, plan, now = Date.now()) {
  const from = Date.parse(record?.from);
  const until = Date.parse(record?.until);
  const fields = ['operator', 'tlsEvidence', 'recoveryEvidence', 'revocationEvidence', 'quiescenceEvidence', 'sqlMode'];
  const accepted = (person) => person?.decision === 'aprovado' &&
    typeof person.name === 'string' && person.name.trim() && typeof person.reference === 'string' && person.reference.trim();
  check(record?.status === 'aprovado' && accepted(record.dba) && accepted(record.operation) &&
    /^[a-z0-9._-]{1,80}$/i.test(record.ticket ?? '') &&
    Object.entries(plan.context).every(([key, value]) => record[key] === value) &&
    fields.every((field) => typeof record[field] === 'string' && record[field].trim()) &&
    isHash(record.backupSha256) && json(record.grants) === json(plan.grants), 'APROVACAO_PENDENTE');
  check(from <= now && now < until && until - from <= 8 * 3600_000, 'JANELA');
  const approval = Object.freeze({
    context: plan.context, ticket: record.ticket, sqlMode: record.sqlMode, backupSha256: record.backupSha256, from, until,
  });
  approved.add(approval);
  return approval;
}

async function verifyIdentity(connection, sqlMode, principal = account) {
  const [server] = await connection.query(`SELECT DATABASE() db, CURRENT_USER() principal, @@port port,
    @@server_id instanceId, @@bind_address bindAddress, @@datadir dataDirectory,
    VERSION() version, @@log_bin binlog, @@session.sql_mode sqlMode, CONNECTION_ID() connectionId`);
  assertHmlServer(server);
  check(server.db === database && server.principal === `${principal}@${HOST}` &&
    server.version === '10.11.16-MariaDB' && Number(server.binlog) === 0 && server.sqlMode === sqlMode, 'IDENTIDADE');
  const status = await connection.query("SHOW SESSION STATUS WHERE Variable_name IN ('Ssl_cipher','Ssl_version')");
  check(status.some(({ Variable_name, Value }) => Variable_name === 'Ssl_cipher' && Value) &&
    status.some(({ Variable_name, Value }) => Variable_name === 'Ssl_version' && /^TLSv1\.[23]$/.test(Value)), 'SESSAO_TLS');
  return server.connectionId;
}

async function verifyProofGrants(connection) {
  const rows = await connection.query('SHOW GRANTS FOR CURRENT_USER');
  const visible = (await connection.query('SHOW DATABASES')).map((row) => Object.values(row)[0]);
  check(visible.includes(database) && visible.every((name) => [database, 'information_schema', 'performance_schema'].includes(name)), 'ESCOPO_PROVA');
  const [usage, scoped] = rows.map((row) => String(Object.values(row)[0]));
  const scope = database.replaceAll('_', '\\_') + '.*';
  const direct = /^GRANT ([A-Z ,]+) ON (\S+) TO /i.exec(scoped);
  check(rows.length === 2 && /^GRANT USAGE ON \*\.\* TO .+\bREQUIRE SSL\s*$/i.test(usage) &&
    direct && !/WITH GRANT OPTION|PROXY/i.test(scoped) &&
    direct[2].replaceAll('`', '').replaceAll('\\\\', '\\') === scope &&
    json(direct[1].split(',').map((item) => item.trim()).sort()) === json(['DELETE', 'INSERT', 'SELECT', 'UPDATE']), 'PRIVILEGIOS_PROVA');
}

function auditRejection(connection, sql, id) {
  return connection.query(sql, [id]).then(
    () => { throw new MigrationError('AUDITORIA_MUTAVEL'); },
    (error) => check(error.sqlState === '45000' && /Audit events are append-only/i.test(error.sqlMessage ?? error.message), 'AUDITORIA_SQLSTATE'),
  );
}

export async function probeAuditAppendOnly(connection) {
  const id = randomUUID();
  const [before] = await connection.query('SELECT COUNT(*) n FROM audit_events WHERE id=?', [id]);
  check(Number(before.n) === 0, 'PROVA_AUDITORIA');
  await connection.beginTransaction();
  try {
    const added = await connection.query(`INSERT INTO audit_events (id, entityType, entityId, action, reason, correlationId)
      VALUES (?, 'HmlAuditProbe', ?, 'HML_AUDIT_PROBE', 'Prova descartavel', ?)`, [id, id, randomUUID()]);
    check(Number(added.affectedRows) === 1, 'INSERCAO_AUDITORIA');
    await auditRejection(connection, "UPDATE audit_events SET reason='Alteracao indevida' WHERE id=?", id);
    await auditRejection(connection, 'DELETE FROM audit_events WHERE id=?', id);
    const [retained] = await connection.query('SELECT reason FROM audit_events WHERE id=?', [id]);
    check(retained?.reason === 'Prova descartavel', 'INTEGRIDADE_AUDITORIA');
  } finally {
    await connection.rollback();
  }
  const [after] = await connection.query('SELECT COUNT(*) n FROM audit_events WHERE id=?', [id]);
  check(Number(after.n) === 0, 'ROLLBACK_PROVA');
  return { insertAccepted: true, updateBlocked: true, deleteBlocked: true, rollbackVerified: true };
}

async function readTriggers(connection) {
  return connection.query(`SELECT TRIGGER_NAME, EVENT_MANIPULATION, EVENT_OBJECT_TABLE, ACTION_ORDER,
    ACTION_TIMING, ACTION_STATEMENT, SQL_MODE, DEFINER FROM information_schema.TRIGGERS
    WHERE TRIGGER_SCHEMA=DATABASE() ORDER BY TRIGGER_NAME`);
}

const triggerDigest = (rows) => hash(json(rows.map(({ DEFINER: _definer, ...definition }) => definition)));
const readHistory = (connection) => connection.query(`SELECT migration_name, checksum, started_at, finished_at,
  rolled_back_at, applied_steps_count FROM _prisma_migrations ORDER BY started_at, migration_name`);

async function auditSnapshot(connection) {
  const rows = await connection.query(`SELECT id, actorId, entityType, entityId, action, beforeJson, afterJson,
    reason, correlationId, CAST(createdAt AS CHAR) AS createdAt FROM audit_events ORDER BY id`);
  return { auditRows: rows.length, auditSha256: hash(json(rows)) };
}

export async function executeAuditRepair(connection, plan, approval, audit, clock = Date.now) {
  check(approved.has(approval) && approval.context === plan.context, 'APROVACAO_PENDENTE');
  const checkWindow = () => check(approval.from <= clock() && clock() < approval.until, 'JANELA');
  checkWindow();
  const connectionId = await verifyIdentity(connection, approval.sqlMode);
  const schemas = (await connection.query('SHOW DATABASES')).map((row) => Object.values(row)[0]);
  check(schemas.includes(database) && schemas.every((name) => [database, 'information_schema', 'performance_schema'].includes(name)), 'ESCOPO_GRANTS');
  verifyGrants(await connection.query('SHOW GRANTS FOR CURRENT_USER'), database, grants);
  const [locked] = await connection.query('SELECT GET_LOCK(?, 0) acquired', [lockKey]);
  check(Number(locked.acquired) === 1, 'CONCORRENCIA');
  try {
    const history = await readHistory(connection);
    verifyHistory(history, plan.prefix, true);
    const structure = () => hmlStructureDigest({ $queryRaw: ([sql]) => connection.query(sql) });
    check(await structure() === expectedStructure, 'ESTRUTURA');
    const before = await readTriggers(connection);
    check(before.length === 37 && triggerDigest(before) === beforeTriggers, 'TRIGGERS_INICIAIS');
    const previousAudit = await auditSnapshot(connection);
    const [owner] = await connection.query('SELECT IS_USED_LOCK(?) owner', [lockKey]);
    check(String(owner.owner) === String(connectionId) &&
      String(await verifyIdentity(connection, approval.sqlMode)) === String(connectionId), 'SESSAO_LOCK');
    checkWindow();
    const id = randomUUID();
    audit({ stage: 'history-start', migration, sha256: migrationSha256 });
    await connection.query(`INSERT INTO _prisma_migrations (id, migration_name, checksum, started_at)
      VALUES (?, ?, ?, UTC_TIMESTAMP(3))`,
      [id, migration, migrationSha256]);
    checkWindow();
    await connection.query(plan.statements[0]);
    const after = await readTriggers(connection);
    check(after.length === 38 && triggerDigest(after) === afterTriggers &&
      after.find((row) => row.TRIGGER_NAME === trigger)?.DEFINER === `${account}@${HOST}` &&
      json(after.filter((row) => row.TRIGGER_NAME !== trigger)) === json(before), 'TRIGGERS_FINAIS');
    check(await structure() === expectedStructure, 'ESTRUTURA');
    check(json(await auditSnapshot(connection)) === json(previousAudit), 'DADOS_AUDITORIA');
    checkWindow();
    const completed = await connection.query(`UPDATE _prisma_migrations SET applied_steps_count=1, finished_at=UTC_TIMESTAMP(3)
      WHERE id=? AND finished_at IS NULL`, [id]);
    check(Number(completed.affectedRows) === 1, 'HISTORICO');
    const finalHistory = await readHistory(connection);
    verifyHistory(finalHistory, [...plan.prefix, { name: migration, sha256: migrationSha256, statements: plan.statements }], true);
    check(json(finalHistory.slice(0, history.length)) === json(history), 'HISTORICO');
    audit({ stage: 'structure-verified', migrations: finalHistory.length, structure: expectedStructure,
      triggers: afterTriggers, ...previousAudit });
  } finally {
    await connection.query('SELECT RELEASE_LOCK(?)', [lockKey]);
  }
}

async function main(args) {
  const plan = planAuditRepair();
  if (args.length === 1 && args[0] === 'Planejar') {
    console.log(JSON.stringify({ ...plan.context, grants, fromMigrations: plan.prefix.length, toMigrations: plan.prefix.length + 1 }, null, 2));
    return;
  }
  check(args.length === 1 && ['Aplicar', 'Verificar'].includes(args[0]), 'MODO');
  const approvalPath = fileURLToPath(approvalUrl);
  check(existsSync(approvalPath) && lstatSync(approvalPath).isFile() &&
    realpathSync(approvalPath).toLowerCase() === approvalPath.toLowerCase(), 'ARQUIVO_ACEITE');
  const approval = reviewAuditApproval(JSON.parse(readFileSync(approvalPath, 'utf8')), plan);
  const proof = args[0] === 'Verificar';
  if (!proof) {
    const backup = fileURLToPath(backupUrl);
    check(existsSync(backup) && lstatSync(backup).isFile() &&
      realpathSync(backup).toLowerCase() === backup.toLowerCase() &&
      hash(readFileSync(backup)) === approval.backupSha256, 'BACKUP');
  }
  const url = proof ? process.env.HML_AUDIT_PROOF_DATABASE_URL : process.env.HML_AUDIT_REPAIR_DATABASE_URL;
  const target = parseDatabaseUrl(url);
  check(process.env.DB_TRANSPORT === 'tls' && target.host === HOST && target.port === PORT &&
    target.database === database && target.user === (proof ? proofAccount : account) && target.password, 'DESTINO_TLS');
  const connection = await mariadb.createConnection({
    ...buildDatabaseConnection(url), multipleStatements: false, localInfile: false, connectTimeout: 5000, socketTimeout: 60_000,
  });
  const journal = new URL(`../.artifacts/hml-mariadb/logs/audit-repair-${approval.ticket}-${randomUUID()}.jsonl`, import.meta.url);
  const audit = (event) => appendFileSync(journal,
    json({ at: new Date(), ticket: approval.ticket, bundleSha256: plan.context.bundleSha256, ...event }) + '\n', { mode: 0o600 });
  try {
    if (proof) {
      await verifyIdentity(connection, approval.sqlMode, proofAccount);
      await verifyProofGrants(connection);
      verifyHistory(await readHistory(connection), [...plan.prefix,
        { name: migration, sha256: migrationSha256, statements: plan.statements }], true);
      check(Date.now() < approval.until, 'JANELA');
      const result = await probeAuditAppendOnly(connection);
      audit({ stage: 'runtime-proof', ...result });
      console.log(JSON.stringify(result));
      return;
    }
    await executeAuditRepair(connection, plan, approval, audit);
    console.log('Estrutura verificada. A prova funcional com a conta de runtime ainda é necessária.');
  } finally {
    await connection.end();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { await main(process.argv.slice(2)); }
  catch (error) {
    console.error(error instanceof MigrationError ? `Reparo bloqueado: ${error.code}` : 'Reparo recusado ou interrompido. Verifique os controles da S07 e o histórico antes de repetir.');
    process.exitCode = 1;
  }
}
