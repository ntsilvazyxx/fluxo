import { appendFileSync, existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import mariadb from 'mariadb';
import { HML_DATABASE, HML_DB_DIRECTORY, HML_DB_SERVER_ID, HML_TEST_DATABASE } from '../backend/src/config/hml.js';
import { loadBlock02Plan } from './hml-block02-plan.mjs';
import { appliedPrefix, check, isHash, loadIncrementalPlan } from './hml-incremental-plan.mjs';
import {
  accountFor, acquireMigrationLock, connectionOptions, CONNECTOR, hash, HOST, MigrationError, PORT,
  readStructureFingerprints, verifySession,
} from './hml-migration-policy.mjs';

export const BLOCK02_EXECUTOR_VERSION = 'B-1.2.1';
export const BLOCK02_MANIFEST_VERSION = 'BLOCO02-20261204';
export const BLOCK02_EXPECTED_STRUCTURE = '64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b';
export const BLOCK02_EXPECTED_TRIGGERS = '105daee81b96c9d2f2720b5ca0fccba7cacc6b0ce0e742662d4b5712ce892fce';
export const BLOCK02_CLONE_REPAIR_NAME = '20261207120000_restore_audit_update_guard';

const root = fileURLToPath(new URL('../', import.meta.url));
const dbRoot = dirname(HML_DB_DIRECTORY);
const paths = (file) => new URL(file, import.meta.url);
const modes = ['Diagnosticar', 'Aplicar', 'Verificar'];
const databases = [HML_TEST_DATABASE, HML_DATABASE];
const present = (value) => typeof value === 'string' && value.trim().length > 0;

function readProtected(file) {
  check(existsSync(file) && realpathSync(file).toLowerCase() === resolve(file).toLowerCase() && lstatSync(file).isFile(), 'CAMINHO');
  return readFileSync(file);
}

export function minimumBlock02Grants(database, pending) {
  accountFor(database);
  const escaped = database.replaceAll('_', '\\_');
  return [
    `REFERENCES,SELECT,TRIGGER ON ${escaped}.*`,
    `INSERT,UPDATE ON ${database}._prisma_migrations`,
    ...[...new Set(pending.flatMap((migration) => migration.createTables))].map((table) => `CREATE ON ${database}.${table}`),
  ].sort();
}

export function verifyBlock02Grants(rows, database, grants, pending) {
  const required = minimumBlock02Grants(database, pending);
  check(Array.isArray(grants) && JSON.stringify([...grants].sort()) === JSON.stringify(required), 'PRIVILEGIOS');
  const escaped = database.replaceAll('_', '\\_');
  const allowed = new Set(['CREATE', 'INSERT', 'UPDATE', 'SELECT', 'TRIGGER', 'REFERENCES']);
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

export function loadBlock02PermanentPlan() {
  const initial = loadIncrementalPlan();
  const block = loadBlock02Plan();
  check(initial.files.length === 15 && block.baseline.migrations === 15, 'BASE');
  check(block.baseline.manifestSha256 === initial.manifestSha256, 'MANIFESTO');
  check(block.files.length === 6, 'LOTE');
  check(!block.files.some(({ name }) => name === BLOCK02_CLONE_REPAIR_NAME), 'CORRECAO_CLONE_PROIBIDA');
  check(block.files.every(({ statements }) => statements.every((sql) => /^CREATE TABLE `[a-z0-9_]+`\s*\(/i.test(sql))), 'DDL_INCREMENTAL');
  const files = [...initial.files, ...block.files];
  const pending = block.files;
  const routineSha256 = hash([
    import.meta.url,
    paths('hml-block02-plan.mjs'),
    paths('hml-migration-manifest-BLOCO02-executor.json'),
    paths('hml-incremental-plan.mjs'),
    paths('hml-migration-manifest-B-1.1.0.json'),
    paths('hml-migration-incremental.mjs'),
    paths('hml-migration-policy.mjs'),
    paths('../backend/src/config/hml.js'),
    paths('../backend/src/infrastructure/database/connection-policy.js'),
    paths('../backend/src/infrastructure/database/hml-schema.js'),
    paths('../backend/src/infrastructure/database/hml-schema-versioned.js'),
    paths('../package-lock.json'),
  ].map((url) => hash(readFileSync(new URL(url)))).join('\n'));
  const context = Object.freeze({
    version: BLOCK02_EXECUTOR_VERSION,
    manifestVersion: BLOCK02_MANIFEST_VERSION,
    connector: CONNECTOR,
    host: HOST,
    port: PORT,
    serverId: HML_DB_SERVER_ID,
    dataDirectory: HML_DB_DIRECTORY,
    baselineManifestSha256: initial.manifestSha256,
    manifestSha256: block.manifestSha256,
    executorSha256: hash(readFileSync(new URL(import.meta.url))),
    routineSha256,
  });
  return Object.freeze({
    context,
    baseline: block.baseline,
    files,
    pending,
    fromMigrations: initial.files.length,
    toMigrations: files.length,
    expectedStructure: BLOCK02_EXPECTED_STRUCTURE,
    expectedTriggers: BLOCK02_EXPECTED_TRIGGERS,
  });
}

const reviewed = new WeakSet();

export function reviewBlock02Approval(record, plan, database, mode, evidence, now = Date.now()) {
  accountFor(database);
  check(modes.includes(mode), 'MODO');
  check(record?.status === 'aprovado' && record.dba?.decision === 'aprovado' && record.operation?.decision === 'aprovado' &&
    /^[a-z\d._-]{1,80}$/i.test(record.ticket ?? '') &&
    [record.dba?.name, record.operation?.name, record.dba?.reference, record.operation?.reference,
      record.operator, record.tlsEvidence, record.recovery, record.revocation, record.quiescenceEvidence].every(present) &&
    Object.entries(plan.context).every(([key, value]) => record[key] === value), 'APROVACAO_PENDENTE');
  const from = Date.parse(record.from);
  const until = Date.parse(record.until);
  check(from <= now && now < until && until - from <= 8 * 3600_000, 'JANELA');
  const target = record.targets?.[database];
  check(target?.account === accountFor(database) && Array.isArray(target.modes) && target.modes.includes(mode) &&
    target.fromMigrations === plan.fromMigrations && target.toMigrations === plan.toMigrations &&
    target.initialStructure === plan.baseline.structureSha256 &&
    target.finalStructure === plan.expectedStructure &&
    target.triggersSha256 === plan.expectedTriggers &&
    isHash(target.backupSha256) && present(target.backupFile), 'ESCOPO_APROVACAO');
  check(JSON.stringify([...(target.grants ?? [])].sort()) === JSON.stringify(minimumBlock02Grants(database, plan.pending)), 'PRIVILEGIOS');
  if (database === HML_DATABASE && mode === 'Aplicar') {
    const acceptance = record.testAcceptance;
    check(acceptance?.status === 'aceito' && present(acceptance.reference) &&
      evidence?.verification && evidence?.integration &&
      hash(evidence.verification) === acceptance.verificationSha256 &&
      hash(evidence.integration) === acceptance.integrationSha256, 'ACEITE_TESTE');
    const verified = JSON.parse(evidence.verification);
    check(verified.database === HML_TEST_DATABASE && verified.ticket === record.ticket &&
      verified.migrations === plan.toMigrations &&
      Object.entries(plan.context).every(([key, value]) => verified[key] === value) &&
      verified.triggers === plan.expectedTriggers &&
      verified.structure === plan.expectedStructure &&
      evidence.integration.toString('utf8').split(/\r?\n/).some((line) => line.trim() === 'Integração concluída.'), 'ACEITE_TESTE');
  }
  const approval = Object.freeze({
    ticket: record.ticket,
    database,
    mode,
    from,
    until,
    ...plan.context,
    fromMigrations: target.fromMigrations,
    toMigrations: target.toMigrations,
    initialStructure: target.initialStructure,
    finalStructure: target.finalStructure,
    triggersSha256: target.triggersSha256,
    backupSha256: target.backupSha256,
    backupFile: target.backupFile,
    grants: Object.freeze([...target.grants]),
  });
  reviewed.add(approval);
  return approval;
}

export async function runBlock02Batch({ connection, plan, approval, audit, clock = Date.now }) {
  check(reviewed.has(approval) && approval.manifestSha256 === plan.context.manifestSha256 &&
    approval.routineSha256 === plan.context.routineSha256, 'APROVACAO_PENDENTE');
  const { database, mode, grants, initialStructure, finalStructure, triggersSha256 } = approval;
  const window = () => check(approval.from <= clock() && clock() < approval.until, 'JANELA');
  window();
  const identity = await verifySession(connection, database);
  const lock = await acquireMigrationLock(connection, database);
  try {
    const guard = async () => {
      window();
      const [owner] = await connection.query('SELECT IS_USED_LOCK(?) AS id', [lock]);
      check(String(owner.id) === String(identity) && String(await verifySession(connection, database)) === String(identity), 'SESSAO_LOCK');
      const schemas = (await connection.query('SHOW DATABASES')).map((row) => Object.values(row)[0]);
      check(schemas.includes(database) && schemas.every((schema) => [database, 'information_schema', 'performance_schema'].includes(schema)), 'ESCOPO_GRANTS');
      verifyBlock02Grants(await connection.query('SHOW GRANTS FOR CURRENT_USER'), database, grants, plan.pending);
      window();
    };
    const readHistory = async () => appliedPrefix(await connection.query(
      'SELECT migration_name, checksum, started_at, finished_at, rolled_back_at, applied_steps_count FROM _prisma_migrations ORDER BY started_at, migration_name',
    ), { baseline: { migrations: plan.fromMigrations }, files: plan.files });
    const verifyFingerprints = async (expectedStruct) => {
      const observed = await readStructureFingerprints(connection, database);
      check(observed.structure === expectedStruct && observed.triggers === triggersSha256, 'ESTRUTURA');
      return observed;
    };
    const readInventory = async () => {
      const [counts] = await connection.query(`SELECT
        (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE') tablesCount,
        (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE()) fks,
        (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE()) constraintsCount,
        (SELECT COUNT(*) FROM (SELECT DISTINCT TABLE_NAME, INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE()) x) indexesCount,
        (SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()) triggersCount`);
      return Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, Number(v)]));
    };

    await guard();
    const applied = await readHistory();
    if (mode === 'Aplicar') check(applied === plan.fromMigrations, 'ORIGEM');
    if (mode === 'Verificar') check(applied === plan.toMigrations, 'HISTORICO');
    const expectedCurrent = applied === plan.fromMigrations ? initialStructure : finalStructure;
    const currentFingerprints = await verifyFingerprints(expectedCurrent);
    if (mode !== 'Aplicar') {
      const inventory = await readInventory();
      if (mode === 'Verificar') {
        check(inventory.tablesCount === 60 && inventory.fks === 119 && inventory.constraintsCount === 279 &&
          inventory.indexesCount === 236 && inventory.triggersCount === 38, 'INVENTARIO');
      }
      return { migrations: applied, pending: plan.toMigrations - applied, ...currentFingerprints, inventory };
    }

    for (const migration of plan.pending) {
      await guard();
      const id = randomUUID();
      audit({ state: 'migration-start', name: migration.name, sha256: migration.sha256 });
      await connection.query(
        'INSERT INTO _prisma_migrations (id, migration_name, checksum) VALUES (?, ?, ?)',
        [id, migration.name, migration.sha256],
      );
      for (const [step, statement] of migration.statements.entries()) {
        window();
        audit({ state: 'statement-start', name: migration.name, step: step + 1 });
        await connection.query(statement);
        audit({ state: 'statement-ok', name: migration.name, step: step + 1 });
      }
      await guard();
      const created = await connection.query(
        `SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE'`,
      );
      const presentTables = new Set(created.map((row) => row.name));
      check(migration.createTables.every((table) => presentTables.has(table)), 'TABELAS_LOTE');
      const mid = await readStructureFingerprints(connection, database);
      check(mid.triggers === triggersSha256, 'TRIGGERS');
      if (migration === plan.pending.at(-1)) {
        check(mid.structure === finalStructure, 'ESTRUTURA');
      }
      window();
      const updated = await connection.query(
        'UPDATE _prisma_migrations SET finished_at=CURRENT_TIMESTAMP(3), applied_steps_count=? WHERE id=? AND finished_at IS NULL',
        [migration.statements.length, id],
      );
      check(updated.affectedRows === 1, 'HISTORICO_ESCRITA');
      audit({ state: 'migration-ok', name: migration.name, sha256: migration.sha256 });
    }

    const migrations = await readHistory();
    check(migrations === plan.toMigrations, 'HISTORICO');
    const finalFingerprints = await verifyFingerprints(finalStructure);
    const inventory = await readInventory();
    check(inventory.tablesCount === 60 && inventory.fks === 119 && inventory.constraintsCount === 279 &&
      inventory.indexesCount === 236 && inventory.triggersCount === 38, 'INVENTARIO');
    return { migrations, ...finalFingerprints, inventory };
  } finally {
    await connection.query('SELECT RELEASE_LOCK(?)', [lock]).catch(() => undefined);
  }
}

async function main() {
  let connection;
  let audit;
  try {
    const { values: { mode, database } } = parseArgs({ options: { mode: { type: 'string' }, database: { type: 'string' } } });
    const account = accountFor(database);
    check(mariadb.version && 'mariadb@' + mariadb.version === CONNECTOR, 'CONECTOR');
    const plan = loadBlock02PermanentPlan();
    if (mode === 'Planejar') {
      console.log(JSON.stringify({
        ...plan.context,
        fromMigrations: plan.fromMigrations,
        toMigrations: plan.toMigrations,
        baseline: plan.baseline,
        expectedStructure: plan.expectedStructure,
        expectedTriggers: plan.expectedTriggers,
        excludedCloneRepair: BLOCK02_CLONE_REPAIR_NAME,
        pending: plan.pending.map(({ statements, ...file }) => ({ ...file, instructions: statements.length })),
        grants: databases.map((name) => ({ database: name, account: accountFor(name), grants: minimumBlock02Grants(name, plan.pending) })),
      }, null, 2));
      return;
    }
    check(modes.includes(mode) && resolve(root).toLowerCase() === resolve('C:/Projetos/Fluxo-HML').toLowerCase() &&
      execFileSync('git', ['branch', '--show-current'], { cwd: root, encoding: 'utf8' }).trim() === 'homologacao', 'WORKTREE');
    const tls = join(dbRoot, 'tls-staging');
    const logs = join(dbRoot, 'logs');
    const ca = join(tls, 'ca.pem');
    const caSha256 = hash(readProtected(ca));
    const record = JSON.parse(readProtected(join(tls, 'bloco02-permanente-aprovacao.json')));
    check(record.caSha256 === caSha256, 'CA');
    const evidence = database === HML_DATABASE && mode === 'Aplicar' ? {
      verification: readProtected(join(logs, 'bloco02-permanente-teste-validado.json')),
      integration: readProtected(join(logs, 'bloco02-permanente-integracao.log')),
    } : undefined;
    const approval = reviewBlock02Approval(record, plan, database, mode, evidence);
    if (mode === 'Aplicar') {
      const backupBytes = readProtected(join(tls, approval.backupFile));
      check(hash(backupBytes) === approval.backupSha256, 'BACKUP');
    }
    check(realpathSync(logs).toLowerCase() === resolve(logs).toLowerCase(), 'CAMINHO');
    const auditFile = join(logs, `bloco02-permanente-${database}-${randomUUID()}.jsonl`);
    appendFileSync(auditFile, '', { flag: 'wx', mode: 0o600 });
    audit = (event) => appendFileSync(auditFile, JSON.stringify({
      at: new Date().toISOString(), ...plan.context, caSha256, ticket: approval.ticket, database, mode, ...event,
    }) + '\n', { flush: true });
    audit({ state: 'start' });
    const { password } = JSON.parse(readFileSync(0, 'utf8'));
    check(present(password) && password.length <= 1024, 'CREDENCIAL');
    const options = connectionOptions(`mysql://${account}:${encodeURIComponent(password)}@${HOST}:${PORT}/${database}`,
      database, { ...process.env, DB_TRANSPORT: 'tls', DB_TLS_CA_FILE: ca });
    check(hash(readProtected(ca)) === caSha256 && Date.now() < approval.until, 'CA_OU_JANELA');
    connection = await mariadb.createConnection(options);
    const result = await runBlock02Batch({ connection, plan, approval, audit });
    audit({ state: 'ok', ...result });
    if (mode === 'Verificar' && database === HML_TEST_DATABASE) {
      const contents = JSON.stringify({ ...plan.context, caSha256, database, ticket: approval.ticket, ...result }, null, 2) + '\n';
      const filename = join(logs, 'bloco02-permanente-teste-validado.json');
      try { appendFileSync(filename, contents, { flag: 'wx', flush: true, mode: 0o600 }); }
      catch (error) {
        if (error.code !== 'EEXIST' || readProtected(filename).toString('utf8') !== contents) throw error;
      }
      console.log(JSON.stringify({ ...result, verificationSha256: hash(contents) }));
    } else {
      console.log(JSON.stringify({ database, mode, ...result }));
    }
  } catch (error) {
    const code = error instanceof MigrationError ? error.code : 'OPERACAO_RECUSADA';
    if (audit) {
      try { audit({ state: 'failed', code }); }
      catch { console.error('Falha adicional na auditoria da B-1.2.1.'); }
    }
    console.error('HML B-1.2.1: ' + code);
    process.exitCode = 1;
  } finally {
    if (connection) await connection.end().catch(() => { process.exitCode = 1; });
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) await main();
