import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import mariadb from 'mariadb';
import { buildDatabaseConnection } from '../backend/src/infrastructure/database/connection-policy.js';
import { assertHmlServer, HML_DATABASE, HML_TEST_DATABASE } from '../backend/src/config/hml.js';
import { hmlStructureDigest } from '../backend/src/infrastructure/database/hml-schema.js';
import { hash } from './hml-migration-policy.mjs';
import { loadBlock02Plan } from './hml-block02-plan.mjs';

const root = path.resolve('C:/Projetos/Fluxo-HML');
const artifacts = path.join(root, '.artifacts', 'hml-mariadb');
const staging = path.join(artifacts, 'tls-staging');
const ca = path.join(staging, 'ca.pem');
const adminFile = path.join(artifacts, 'admin.json');
const approvalFile = path.join(staging, 'bloco02-qualificacao-autorizacao.json');
const resultFile = path.join(staging, 'bloco02-qualificacao-resultado.json');
const logFile = path.join(staging, 'bloco02-qualificacao.jsonl');
const dumpFile = path.join(staging, 'bloco02-ref-pre-migracao.sql');
const db = 'seaf_hml_ref_block02';
const ddlUser = 'seaf_hml_ddl_block02';
const ddlAccount = `'${ddlUser}'@'127.0.0.1'`;
const ddlPassword = 'Aa9!' + randomBytes(32).toString('hex');
const json = (value) => JSON.stringify(value, (_key, item) => typeof item === 'bigint' ? String(item) : item);
const backtick = (name) => '`' + name.replaceAll('`', '``') + '`';

async function connect(database, credentials, locked = false) {
  const url = `mysql://${encodeURIComponent(credentials.user)}:${encodeURIComponent(credentials.password)}@127.0.0.1:3307/${database}`;
  return mariadb.createConnection({
    ...buildDatabaseConnection(url, { DB_TRANSPORT: 'tls', DB_TLS_CA_FILE: ca }),
    multipleStatements: false, trace: false, debug: false,
  });
}

async function identify(connection, database, accountName) {
  const [server] = await connection.query(`SELECT DATABASE() db, CURRENT_USER() account, @@port port,
    @@server_id instanceId, @@bind_address bindAddress, @@datadir dataDirectory, VERSION() version,
    @@log_bin binlog, CONNECTION_ID() connectionId`);
  assertHmlServer(server);
  assert.equal(server.db, database);
  assert.equal(server.account.split('@')[0], accountName);
  assert.equal(Number(server.binlog), 0);
  const status = await connection.query("SHOW SESSION STATUS WHERE Variable_name IN ('Ssl_cipher','Ssl_version')");
  const tls = Object.fromEntries(status.map((row) => [row.Variable_name, row.Value]));
  assert(tls.Ssl_cipher && ['TLSv1.2', 'TLSv1.3'].includes(tls.Ssl_version));
  return { server, tls };
}

async function history(connection) {
  return connection.query(`SELECT migration_name, checksum, started_at, finished_at, rolled_back_at,
    applied_steps_count FROM _prisma_migrations ORDER BY started_at, migration_name`);
}

async function dataDigest(connection) {
  const candidateTables = new Set(plan.files.flatMap((file) => file.createTables));
  const tables = await connection.query(`SELECT TABLE_NAME name FROM information_schema.TABLES
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE'
    AND TABLE_NAME NOT IN ('_prisma_migrations') ORDER BY TABLE_NAME`);
  const result = [];
  for (const { name } of tables) {
    if (candidateTables.has(name)) continue;
    const rows = await connection.query(`SELECT * FROM ${backtick(name)}`);
    result.push([name, rows.length, hash(json(rows.map(json).sort()))]);
  }
  return { tableCount: tables.length, dataCount: result.reduce((sum, item) => sum + item[1], 0),
    hash: hash(json(result)) };
}

async function structural(connection) {
  const [counts] = await connection.query(`SELECT
    (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE') tablesCount,
    (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE()) fks,
    (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE()) constraintsCount,
    (SELECT COUNT(*) FROM (SELECT DISTINCT TABLE_NAME, INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE()) x) indexesCount,
    (SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()) triggersCount`);
  const triggers = await connection.query(`SELECT TRIGGER_NAME, EVENT_MANIPULATION, EVENT_OBJECT_TABLE,
    ACTION_ORDER, ACTION_TIMING, ACTION_STATEMENT, SQL_MODE, DEFINER
    FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() ORDER BY TRIGGER_NAME`);
  const triggerPayload = triggers.map(({ DEFINER: _definer, ...row }) => row);
  return {
    ...Object.fromEntries(Object.entries(counts).map(([key, value]) => [key, Number(value)])),
    structure: await hmlStructureDigest({ $queryRaw: (strings) => connection.query(strings[0]) }),
    triggers: hash(json(triggerPayload)),
  };
}

const approval = JSON.parse(fs.readFileSync(approvalFile, 'utf8'));
const admin = JSON.parse(fs.readFileSync(adminFile, 'utf8'));
const plan = loadBlock02Plan();
const report = { ticket: approval.ticket, database: db, from: approval.from, until: approval.until,
  manifestSha256: plan.manifestSha256, migrations: plan.files.map((file) => ({ name: file.name, sha256: file.sha256 })),
  events: [] };
let adminConnection;
let sourceConnection;
let ddlConnection;
let cloneConnection;
let tempCreated = false;
let revoked = false;

const checkWindow = () => {
  const now = Date.now();
  assert(Date.parse(approval.from) <= now && now < Date.parse(approval.until), 'JANELA');
};
const mark = (stage, details = {}) => {
  report.events.push({ stage, at: new Date().toISOString(), ...details });
  fs.appendFileSync(logFile, json({ at: new Date().toISOString(), stage, ...details }) + '\n', { flush: true });
  console.log(stage);
};

function nativeRestore() {
  checkWindow();
  const restore = spawnSync('C:/xampp/mysql/bin/mariadb.exe', [
    '--no-defaults', '--protocol=TCP', '--host=127.0.0.1', '--port=3307',
    '--user=' + admin.user, '--ssl', '--ssl-verify-server-cert', '--ssl-ca=' + ca,
    '--binary-mode', '--database=' + db,
  ], {
    env: { ...process.env, MYSQL_PWD: admin.password },
    input: fs.readFileSync(dumpFile),
    windowsHide: true, maxBuffer: 64 * 1024 * 1024,
  });
  assert.equal(restore.status, 0, 'RESTAURACAO_DESCARTAVEL_FALHOU');
}

try {
  fs.writeFileSync(logFile, '', { flag: 'wx', mode: 0o600 });
  checkWindow();
  assert.equal(execFileSync('git', ['branch', '--show-current'], { cwd: root, encoding: 'utf8' }).trim(), 'homologacao');
  assert.equal(plan.baseline.migrations, 15);

  adminConnection = await connect('information_schema', admin);
  await identify(adminConnection, 'information_schema', admin.user);

  const [lock] = await adminConnection.query('SELECT GET_LOCK(?,0) acquired', ['fluxo-hml-block02-qualification']);
  assert.equal(Number(lock.acquired), 1, 'CONCORRENCIA');

  const [exists] = await adminConnection.query(`SELECT
    (SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=?) schemaCount,
    (SELECT COUNT(*) FROM mysql.user WHERE User=? AND Host='127.0.0.1') userCount`,
  [db, ddlUser]);
  assert.equal(Number(exists.schemaCount), 0, 'SCHEMA_DESCARTAVEL_PREEXISTENTE');
  assert.equal(Number(exists.userCount), 0, 'CONTA_DESCARTAVEL_PREEXISTENTE');

  sourceConnection = await connect(HML_TEST_DATABASE, admin);
  await identify(sourceConnection, HML_TEST_DATABASE, admin.user);
  const sourceHistory = await history(sourceConnection);
  assert.equal(sourceHistory.length, 15);
  for (const [index, row] of sourceHistory.entries()) {
    assert(row.finished_at && !row.rolled_back_at);
  }
  const sourceStructure = await structural(sourceConnection);
  const sourceData = await dataDigest(sourceConnection);
  report.baseline = { structure: sourceStructure, data: sourceData, historyCount: sourceHistory.length };
  mark('baseline-descartavel-inspecionado', { structure: sourceStructure.structure, historyCount: sourceHistory.length });

  const dump = spawnSync('C:/xampp/mysql/bin/mariadb-dump.exe', [
    '--no-defaults', '--protocol=TCP', '--host=127.0.0.1', '--port=3307',
    '--user=' + admin.user, '--ssl', '--ssl-verify-server-cert', '--ssl-ca=' + ca,
    '--single-transaction', '--quick', '--skip-lock-tables', '--skip-add-locks', '--hex-blob',
    HML_TEST_DATABASE,
  ], {
    env: { ...process.env, MYSQL_PWD: admin.password },
    windowsHide: true, maxBuffer: 64 * 1024 * 1024,
  });
  assert.equal(dump.status, 0, 'DUMP_FALHOU');
  fs.writeFileSync(dumpFile, dump.stdout, { flag: 'wx', mode: 0o600, flush: true });
  report.backup = { bytes: dump.stdout.length, sha256: hash(fs.readFileSync(dumpFile)) };
  mark('backup-descartavel-criado', report.backup);

  await adminConnection.query(`CREATE DATABASE ${backtick(db)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  nativeRestore();
  cloneConnection = await connect(db, admin);
  await identify(cloneConnection, db, admin.user);
  const cloneStructure = await structural(cloneConnection);
  const cloneData = await dataDigest(cloneConnection);
  assert.equal(cloneStructure.structure, sourceStructure.structure);
  assert.deepEqual(cloneData, sourceData);
  mark('clone-descartavel-restaurado', { structure: cloneStructure.structure, data: cloneData });

  await adminConnection.query(`CREATE USER ${ddlAccount} IDENTIFIED BY ? REQUIRE SSL ACCOUNT UNLOCK`, [ddlPassword]);
  tempCreated = true;
  await adminConnection.query(`GRANT SELECT, TRIGGER ON ${backtick(db.replaceAll('_', '\\_'))}.* TO ${ddlAccount}`);
  await adminConnection.query(`GRANT INSERT, UPDATE ON ${backtick(db)}.${backtick('_prisma_migrations')} TO ${ddlAccount}`);
  await adminConnection.query(`GRANT REFERENCES ON ${backtick(db)}.* TO ${ddlAccount}`);
  for (const file of plan.files) {
    for (const table of file.createTables) {
      await adminConnection.query(`GRANT CREATE ON ${backtick(db)}.${backtick(table)} TO ${ddlAccount}`);
    }
  }

  ddlConnection = await connect(db, { user: ddlUser, password: ddlPassword });
  await identify(ddlConnection, db, ddlUser);
  const visible = (await ddlConnection.query('SHOW DATABASES')).map((row) => Object.values(row)[0]);
  assert(visible.includes(db) && visible.every((name) => [db, 'information_schema', 'performance_schema'].includes(name)), 'ESCOPO');

  for (const file of plan.files) {
    checkWindow();
    const id = randomUUID();
    await ddlConnection.query(`INSERT INTO _prisma_migrations
      (id, migration_name, checksum) VALUES (?, ?, ?)`, [id, file.name, file.sha256]);
    for (const [index, statement] of file.statements.entries()) {
      await ddlConnection.query(statement);
      mark('statement-aplicada', { migration: file.name, step: index + 1 });
    }
    const updated = await ddlConnection.query(`UPDATE _prisma_migrations
      SET finished_at=CURRENT_TIMESTAMP(3), applied_steps_count=? WHERE id=? AND finished_at IS NULL`,
    [file.statements.length, id]);
    assert.equal(updated.affectedRows, 1);
  }

  const finalHistory = await history(ddlConnection);
  assert.equal(finalHistory.length, 21);
  assert(finalHistory.every((row) => row.finished_at && !row.rolled_back_at));
  const finalStructure = await structural(ddlConnection);
  const finalData = await dataDigest(ddlConnection);
  assert.equal(finalStructure.tablesCount, sourceStructure.tablesCount + 14);
  assert.deepEqual(finalData.hash, sourceData.hash);
  report.final = { structure: finalStructure, data: finalData, historyCount: finalHistory.length };
  mark('lote-bloco02-aplicado-e-verificado', report.final);

  fs.writeFileSync(resultFile, json(report) + '\n', { flag: 'wx', mode: 0o600, flush: true });
  console.log(JSON.stringify(report, null, 2));
} finally {
  if (tempCreated && adminConnection) {
    try {
      await adminConnection.query(`REVOKE ALL PRIVILEGES, GRANT OPTION FROM ${ddlAccount}`);
      await adminConnection.query(`DROP USER ${ddlAccount}`);
      revoked = true;
      mark('conta-ddl-descartavel-revogada');
    } catch (error) {
      report.cleanupError = error.code ?? error.name;
    }
  }
  await Promise.allSettled([ddlConnection, cloneConnection, sourceConnection, adminConnection].filter(Boolean).map((connection) => connection.end()));
}
