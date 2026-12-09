import { randomUUID } from 'node:crypto';
import { appendFileSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import mariadb from 'mariadb';
import { buildDatabaseConnection } from '../backend/src/infrastructure/database/connection-policy.js';
import { hmlStructureDigest } from '../backend/src/infrastructure/database/hml-schema.js';
import { validateM22Statements } from './hml-migration-m22-diligences.mjs';
import { hash } from './hml-migration-policy.mjs';
import {
  EXPECTED_AFTER_TRIGGERS, EXPECTED_CA_SHA256, EXPECTED_SQL_MODE, EXPECTED_STRUCTURE,
  TARGET_DATABASE, TARGET_DATADIR, TARGET_HOST, loadMigrations21,
} from './original-audit-repair-3306.mjs';

const ticket = 'M22-ORIGINAL-3306-20261209';
const account = 'seaf_m22_original_ddl';
const ca = 'C:/Projetos/Fluxo-TLS-3306/ca.pem';
const root = 'C:/Projetos/Fluxo-Backups-3306';
const targetStructure = 'cfe1a6ac05d1fd977b0d592741b08c6dd5e8a1b968a4f624b5a93f515f07e118';
const grants = [
  'REFERENCES,SELECT,TRIGGER ON ' + TARGET_DATABASE.replaceAll('_', '\\_') + '.*',
  ...[
    ['INSERT,UPDATE', '_prisma_migrations'],
    ['CREATE,INSERT,SELECT', 'diligence_rule_sets'],
    ['ALTER,CREATE,INSERT,SELECT', 'diligence_rule_steps'],
    ['ALTER,SELECT', 'task_cycles'],
    ['ALTER,INDEX,SELECT', 'task_diligences'],
  ].map(([privileges, table]) => privileges + ' ON ' + TARGET_DATABASE + '.' + table),
].sort();
const quote = (name) => '`' + name.replaceAll('`', '``') + '`';
const encode = (value) => JSON.stringify(value, (_, entry) => typeof entry === 'bigint' ? String(entry) : entry);
const check = (condition, code) => { if (!condition) throw new Error(code); };

function protectedPath(path) {
  const absolute = realpathSync(path);
  check(absolute.toLowerCase() === resolve(path).toLowerCase() &&
    absolute.toLowerCase().startsWith(realpathSync(root).toLowerCase() + sep), 'ARTEFATO_FORA_DO_DIRETORIO');
  return absolute;
}

function plan() {
  const manifest = readFileSync(new URL('./hml-migration-manifest-M22-diligences.json', import.meta.url));
  const { name, sha256 } = JSON.parse(manifest).migration;
  const sql = readFileSync(new URL('../backend/prisma/hml-candidates/' + name + '/migration.sql', import.meta.url));
  const caSha256 = hash(readFileSync(ca));
  check(hash(sql) === sha256 && caSha256 === EXPECTED_CA_SHA256, 'HASH_SQL_OU_CA');
  const baseline = loadMigrations21();
  return {
    version: 'M22-ORIGINAL-3306-1.0.0', ticket, account, grants, caSha256, name, sqlSha256: sha256,
    executorSha256: hash(readFileSync(new URL(import.meta.url))),
    manifestSha256: hash(manifest), baselineSha256: baseline.manifestSha256,
    dependenciesSha256: hash(encode([
      './hml-migration-m22-diligences.mjs', './hml-migration-policy.mjs', './original-audit-repair-3306.mjs',
      '../backend/src/infrastructure/database/hml-schema.js',
      '../backend/src/infrastructure/database/connection-policy.js',
    ].map((path) => [path, hash(readFileSync(new URL(path, import.meta.url)))]))),
    baseline: baseline.files.map(({ name, sha256 }) => ({ name, sha256 })),
    statements: validateM22Statements(sql.toString('utf8')),
  };
}

function verifyGrants(rows) {
  const actual = [];
  let ssl = false;
  for (const row of rows) {
    const line = String(Object.values(row)[0]);
    const match = /^GRANT ([A-Z ,]+) ON (\S+) TO /i.exec(line);
    check(match && !/\bWITH\b/i.test(line), 'GRANT_EXTRA');
    const [, raw, scope] = match;
    if (raw === 'USAGE' && scope === '*.*') {
      ssl = / REQUIRE SSL$/.test(line);
    } else {
      actual.push(raw.split(',').map((value) => value.trim()).sort().join(',') + ' ON ' +
        scope.replaceAll('`', '').replaceAll('\\\\', '\\'));
    }
  }
  check(ssl && encode(actual.sort()) === encode(grants), 'GRANTS_OU_TLS_CONTA');
}

async function verifySession(conn, { port, scratch, user }) {
  const [identity] = await conn.query('SELECT @@port AS port, @@server_id AS serverId, @@datadir AS datadir, @@bind_address AS bindAddress, VERSION() AS version, CURRENT_USER() AS account, DATABASE() AS db');
  const tls = Object.fromEntries((await conn.query("SHOW SESSION STATUS WHERE Variable_name IN ('Ssl_version','Ssl_cipher')"))
    .map(({ Variable_name, Value }) => [Variable_name, Value]));
  const expectedAccount = user === 'root' && !scratch ? 'root@localhost' : user + '@' + TARGET_HOST;
  check(Number(identity.port) === port && Number(identity.serverId) === (scratch ? 331200 : 1) &&
    resolve(identity.datadir).toLowerCase() === resolve(scratch ? resolve(scratch, 'data') : TARGET_DATADIR).toLowerCase() &&
    identity.bindAddress === TARGET_HOST && identity.db === TARGET_DATABASE && identity.account === expectedAccount &&
    identity.version.startsWith('10.11.16-MariaDB') && tls.Ssl_version === 'TLSv1.3' && tls.Ssl_cipher, 'IDENTIDADE_OU_TLS');
  return { ...identity, tls };
}

async function snapshot(conn, original, excludeMigration) {
  const metadata = await conn.query("SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME, ORDINAL_POSITION");
  const grouped = Map.groupBy(metadata, ({ TABLE_NAME }) => TABLE_NAME);
  const tables = [];
  for (const [table, definitions] of grouped) {
    const previous = original?.find((entry) => entry.table === table);
    if (original && !previous) continue;
    const columns = previous?.columns ?? definitions.map(({ COLUMN_NAME }) => COLUMN_NAME);
    const params = table === '_prisma_migrations' && excludeMigration ? [excludeMigration] : [];
    const rows = await conn.query('SELECT ' + columns.map(quote).join(',') + ' FROM ' + quote(table) +
      (params.length ? ' WHERE id <> ?' : ''), params);
    tables.push({ table, columns, count: rows.length, sha256: hash(encode(rows.map(encode).sort())) });
  }
  return { records: tables.reduce((n, table) => n + table.count, 0), sha256: hash(encode(tables)), tables };
}

async function inspect(conn) {
  const triggers = await conn.query('SELECT TRIGGER_NAME, EVENT_MANIPULATION, EVENT_OBJECT_TABLE, ACTION_ORDER, ACTION_TIMING, ACTION_STATEMENT, SQL_MODE FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() ORDER BY TRIGGER_NAME');
  check(triggers.every((row) => row.ACTION_STATEMENT), 'TRIGGERS_SEM_DEFINICAO');
  const [totals] = await conn.query("SELECT (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE') AS tables, (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE()) AS constraintsCount, (SELECT COUNT(DISTINCT TABLE_NAME, INDEX_NAME) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE()) AS indexes");
  const keys = await conn.query('SELECT TABLE_NAME, CONSTRAINT_NAME, COLUMN_NAME, REFERENCED_TABLE_SCHEMA, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION');
  const relations = Map.groupBy(keys, (row) => encode([row.TABLE_NAME, row.CONSTRAINT_NAME]));
  let orphans = 0;
  for (const group of relations.values()) {
    const { TABLE_NAME, REFERENCED_TABLE_NAME, REFERENCED_TABLE_SCHEMA } = group[0];
    check(REFERENCED_TABLE_SCHEMA === TARGET_DATABASE, 'FK_FORA_DO_SCHEMA');
    const children = group.map(({ COLUMN_NAME }) => 'c.' + quote(COLUMN_NAME) + ' IS NOT NULL').join(' AND ');
    const joined = group.map(({ COLUMN_NAME, REFERENCED_COLUMN_NAME }) => 'p.' + quote(REFERENCED_COLUMN_NAME) +
      '=c.' + quote(COLUMN_NAME)).join(' AND ');
    const [row] = await conn.query('SELECT COUNT(*) AS n FROM ' + quote(TABLE_NAME) + ' c WHERE ' + children +
      ' AND NOT EXISTS (SELECT 1 FROM ' + quote(REFERENCED_TABLE_NAME) + ' p WHERE ' + joined + ')');
    orphans += Number(row.n);
  }
  return {
    ...Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, Number(value)])),
    structure: await hmlStructureDigest({ $queryRaw: ([sql]) => conn.query(sql) }),
    triggerCount: triggers.length, triggerSha256: hash(encode(triggers)), foreignKeys: relations.size, orphans,
  };
}

async function history(conn, migrationPlan, applied = false) {
  const actual = await conn.query('SELECT migration_name, checksum, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY migration_name');
  const expected = [...migrationPlan.baseline];
  if (applied) expected.push({ name: migrationPlan.name, sha256: migrationPlan.sqlSha256 });
  check(actual.length === expected.length && expected.every(({ name, sha256 }, i) =>
    actual[i].migration_name === name && actual[i].checksum === sha256 &&
    actual[i].finished_at && !actual[i].rolled_back_at), 'HISTORICO_PRISMA');
  return actual.length;
}

function approve(path, migrationPlan) {
  const approval = JSON.parse(readFileSync(protectedPath(path), 'utf8'));
  check(approval.ticket === ticket && approval.status === 'aprovado' && approval.database === TARGET_DATABASE &&
    approval.host === TARGET_HOST && approval.port === 3306 && approval.serverId === 1 && approval.account === account &&
    ['dba', 'operation', 'quiescence', 'recovery', 'revocation'].every((key) =>
      typeof approval[key] === 'string' && approval[key].trim()), 'ACEITE_PENDENTE');
  check(['version', 'caSha256', 'executorSha256', 'manifestSha256', 'baselineSha256', 'sqlSha256', 'dependenciesSha256']
    .every((key) => approval[key] === migrationPlan[key]), 'HASH_DO_ACEITE');
  const from = Date.parse(approval.from);
  const until = Date.parse(approval.until);
  const window = () => check(from <= Date.now() && Date.now() < until && until - from <= 8 * 3600_000, 'JANELA_UTC');
  window();
  const copies = [approval.backup1, approval.backup2].map(protectedPath);
  check(copies[0] !== copies[1] && copies.every((file) => hash(readFileSync(file)) === approval.backupSha256),
    'BACKUPS_DIVERGENTES');
  check(/^[a-f0-9]{64}$/.test(approval.dataSha256), 'HASH_DADOS');
  return { window, evidence: dirname(copies[0]), dataSha256: approval.dataSha256 };
}

async function run(mode, context, input, migrationPlan) {
  const { port, user, approval } = context;
  const conn = await mariadb.createConnection({
    ...buildDatabaseConnection('mysql://' + user + ':' + encodeURIComponent(input.password ?? '') +
      '@' + TARGET_HOST + ':' + port + '/' + TARGET_DATABASE, { DB_TRANSPORT: 'tls', DB_TLS_CA_FILE: ca }),
    dateStrings: true,
  });
  const log = approval && resolve(approval.evidence, 'm22-executor-' + randomUUID() + '.jsonl');
  const audit = (data) => appendFileSync(log, encode({ at: new Date().toISOString(), ...data }) + '\n', { flush: true });
  let lock;
  try {
    const identity = await verifySession(conn, context);
    await conn.query('SET SESSION sql_mode = ?', [EXPECTED_SQL_MODE]);
    if (approval) {
      verifyGrants(await conn.query('SHOW GRANTS FOR CURRENT_USER'));
      const schemas = (await conn.query('SHOW DATABASES')).map((row) => Object.values(row)[0]);
      check(schemas.every((name) => [TARGET_DATABASE, 'information_schema', 'performance_schema'].includes(name)), 'SCHEMAS_EXTRAS');
      const key = 'fluxo-m22-original-' + port;
      const [result] = await conn.query('SELECT GET_LOCK(?, 0) AS acquired', [key]);
      check(Number(result.acquired) === 1, 'LOCK_M22');
      lock = key;
    }
    const migrations = await history(conn, migrationPlan);
    const before = await inspect(conn);
    const data = await snapshot(conn);
    if (mode === 'Diagnosticar') return { identity, migrations, ...before, data };
    check(data.sha256 === approval.dataSha256 && before.structure === EXPECTED_STRUCTURE &&
      before.triggerSha256 === EXPECTED_AFTER_TRIGGERS && before.triggerCount === 38 &&
      before.tables === 60 && before.foreignKeys === 119 && before.orphans === 0, 'BASE_DIVERGENTE');
    approval.window();
    const id = randomUUID();
    audit({ phase: 'start', id, before, dataSha256: data.sha256 });
    await conn.query('INSERT INTO _prisma_migrations (id, checksum, migration_name, started_at, applied_steps_count) VALUES (?,?,?,UTC_TIMESTAMP(3),0)',
      [id, migrationPlan.sqlSha256, migrationPlan.name]);
    for (const [index, statement] of migrationPlan.statements.entries()) {
      approval.window();
      audit({ phase: 'statement-start', step: index + 1 });
      await conn.query(statement);
      await conn.query('UPDATE _prisma_migrations SET applied_steps_count=? WHERE id=? AND finished_at IS NULL', [index + 1, id]);
      audit({ phase: 'statement-end', step: index + 1 });
    }
    const after = await inspect(conn);
    const preserved = await snapshot(conn, data.tables, id);
    const seeds = await conn.query("SELECT s.position,s.days,s.unit FROM diligence_rule_sets r JOIN diligence_rule_steps s ON s.ruleSetId=r.id WHERE r.code='OPERATIONAL_DEFAULT' AND r.isDefault=1 AND r.maxDiligences=3 AND r.status='APPROVED' ORDER BY s.position");
    check(after.structure === targetStructure && after.tables === 62 && after.foreignKeys === 122 &&
      after.orphans === 0 && after.triggerCount === 38 && after.triggerSha256 === EXPECTED_AFTER_TRIGGERS &&
      preserved.sha256 === data.sha256 && encode(seeds.map(Object.values)) === encode([
        [1, 7, 'BUSINESS_DAYS'], [2, 5, 'BUSINESS_DAYS'], [3, 3, 'BUSINESS_DAYS'],
      ]), 'ESTADO_FINAL_DIVERGENTE');
    approval.window();
    await conn.query('UPDATE _prisma_migrations SET finished_at=UTC_TIMESTAMP(3) WHERE id=? AND finished_at IS NULL', [id]);
    const result = { migrations: await history(conn, migrationPlan, true), ...after, preserved: data.sha256, log };
    audit({ phase: 'verified', ...result });
    return result;
  } catch (error) {
    if (log) audit({ phase: 'failed', code: error.code ?? 'VALIDACAO' });
    throw error;
  } finally {
    if (lock) await conn.query('SELECT RELEASE_LOCK(?)', [lock]).catch(() => undefined);
    await conn.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [mode = 'Planejar', target, evidence] = process.argv.slice(2);
    const migrationPlan = plan();
    if (mode === 'Planejar') {
      const { statements, ...summary } = migrationPlan;
      console.log(encode({ ...summary, statementCount: statements.length }));
    } else {
      check(['Diagnosticar', 'Aplicar'].includes(mode) && ['original', 'ensaio'].includes(target), 'MODO_OU_DESTINO');
      const input = JSON.parse(readFileSync(0, 'utf8'));
      const scratch = target === 'ensaio' ? protectedPath(evidence) : undefined;
      const port = scratch ? 3312 : 3306;
      const user = mode === 'Diagnosticar' ? 'root' : account;
      const approval = mode === 'Diagnosticar' ? null : scratch ?
        { evidence: scratch, dataSha256: input.dataSha256, window: () => {} } : approve(evidence, migrationPlan);
      console.log(encode(await run(mode, { port, scratch, user, approval }, input, migrationPlan)));
    }
  } catch (error) {
    console.error(error.code ?? (/^[A-Z0-9_]+$/.test(error.message) ? error.message : 'OPERACAO_RECUSADA'));
    process.exitCode = 1;
  }
}
