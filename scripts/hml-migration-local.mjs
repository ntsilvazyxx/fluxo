import { appendFileSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import mariadb from 'mariadb';
import { HML_DATABASE, HML_TEST_DATABASE, HML_DB_DIRECTORY, HML_DB_SERVER_ID } from '../backend/src/config/hml.js';
import { HOST, PORT, CONNECTOR, MigrationError, accountFor, acquireMigrationLock, connectionOptions,
  hash, readPlan, readStructureFingerprints, verifyGrants, verifyHistory, verifySession } from './hml-migration-policy.mjs';

const VERSION = 'B-1.0.1';
const root = fileURLToPath(new URL('../', import.meta.url));
const dbRoot = path.dirname(HML_DB_DIRECTORY);
const tls = path.join(dbRoot, 'tls-staging');
const logs = path.join(dbRoot, 'logs');
const source = (file) => new URL(file, import.meta.url);
const manifest = source('hml-migration-manifest.json');
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const check = (valid, code) => { if (!valid) throw new MigrationError(code); };
const digest = (input) => typeof input === 'string' && /^[0-9a-f]{64}$/.test(input);
const present = (input) => typeof input === 'string' && input.trim().length > 0;
const expectedDatabases = [HML_TEST_DATABASE, HML_DATABASE];
const reviewed = new WeakSet();
const acceptedTest = new WeakSet();

function operationContext() {
  const files = [import.meta.url, source('hml-migration-policy.mjs'), manifest, source('../package-lock.json'),
    source('../backend/src/config/hml.js'), source('../backend/src/infrastructure/database/connection-policy.js'),
    source('../backend/src/infrastructure/database/hml-schema.js')];
  return {
    version: VERSION, connector: CONNECTOR, host: HOST, port: PORT, serverId: HML_DB_SERVER_ID,
    dataDirectory: HML_DB_DIRECTORY, manifestSha256: hash(readFileSync(manifest)),
    routineSha256: hash(files.map(file => hash(readFileSync(new URL(file)))).join('\n')),
  };
}

export function validateLocalApproval(record, context, database, mode, now = Date.now()) {
  accountFor(database);
  check(['Diagnosticar', 'Aplicar', 'Verificar'].includes(mode), 'MODO');
  check(record && record.status === 'aprovado' && record.dba?.decision === 'aprovado' &&
    record.operation?.decision === 'aprovado' &&
    [record.dba.name, record.operation.name, record.operator, record.tlsEvidence, record.recovery,
      record.dba.reference, record.operation.reference].every(present) &&
    /^[a-z\d._-]{1,80}$/i.test(record.ticket ?? ''), 'APROVACAO_PENDENTE');
  const from = Date.parse(record.from);
  const until = Date.parse(record.until);
  check(from <= now && now < until, 'JANELA');
  check(Object.entries(context).every(([key, value]) => record[key] === value) &&
    JSON.stringify(record.databases) === JSON.stringify(expectedDatabases) && digest(record.structureSha256), 'ESCOPO_APROVACAO');
  for (const name of expectedDatabases) {
    const target = record.targets?.[name];
    check(target?.account === accountFor(name) && digest(target.triggersSha256) &&
      Array.isArray(target.grants) && target.grants.length > 0 && target.grants.every(present), 'ESCOPO_APROVACAO');
  }
  if (database === HML_DATABASE && mode === 'Aplicar') {
    const acceptance = record.testAcceptance;
    check(acceptance?.status === 'aceito' && present(acceptance.reference) &&
      digest(acceptance.verificationSha256) && digest(acceptance.integrationSha256), 'ACEITE_TESTE');
  }
  const approved = Object.freeze({ ticket: record.ticket, until, database, mode,
    grants: Object.freeze([...record.targets[database].grants]), structureSha256: record.structureSha256,
    triggersSha256: record.targets[database].triggersSha256 });
  reviewed.add(approved);
  return approved;
}

function readLocalFile(file) {
  check(realpathSync(file).toLowerCase() === path.resolve(file).toLowerCase() && lstatSync(file).isFile(), 'CAMINHO');
  return readFileSync(file);
}

export function validateTestEvidence(record, context, result, integration, approval) {
  check(reviewed.has(approval) && approval.database === HML_DATABASE && approval.mode === 'Aplicar' &&
    approval.ticket === record.ticket && approval.structureSha256 === record.structureSha256, 'ACEITE_TESTE');
  const evidence = JSON.parse(result);
  check(hash(result) === record.testAcceptance.verificationSha256 &&
    evidence.ticket === record.ticket && evidence.database === HML_TEST_DATABASE &&
    evidence.migrations === 14 && evidence.structure === record.structureSha256 &&
    evidence.triggers === record.targets[HML_TEST_DATABASE].triggersSha256 &&
    Object.entries(context).every(([key, value]) => evidence[key] === value), 'ACEITE_TESTE');
  check(hash(integration) === record.testAcceptance.integrationSha256 && integration.toString('utf8').split(/\r?\n/).some(line => line.trim() === 'Integração concluída.'), 'ACEITE_TESTE');
  acceptedTest.add(approval);
}

async function currentHistory(connection) {
  const objects = await connection.query('SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()');
  const exists = objects.some(({ name }) => name === '_prisma_migrations');
  check(exists || objects.length === 0, 'HISTORICO');
  return { exists, rows: exists ? await connection.query(`SELECT migration_name, checksum, finished_at, rolled_back_at,
    applied_steps_count FROM _prisma_migrations ORDER BY started_at, migration_name`) : [] };
}

const createHistory = `CREATE TABLE _prisma_migrations (
  id VARCHAR(36) NOT NULL PRIMARY KEY, checksum VARCHAR(64) NOT NULL, finished_at DATETIME(3),
  migration_name VARCHAR(255) NOT NULL, logs TEXT, rolled_back_at DATETIME(3),
  started_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), applied_steps_count INTEGER UNSIGNED NOT NULL DEFAULT 0
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`;

function referenceTables(plan) {
  const tables = new Set();
  for (const { statements } of plan) {
    for (const statement of statements) {
      if (!/^(?:CREATE|ALTER) TABLE\s/i.test(statement)) continue;
      for (const [, table] of statement.matchAll(/\bFOREIGN KEY\s*\([^)]*\)\s*REFERENCES\s+`([a-z0-9_]+)`\s*\(/gi)) {
        tables.add(table);
      }
    }
  }
  return tables;
}

function verifyLocalGrants(rows, database, approvedGrants, plan) {
  // Check REFERENCES in full before delegating the remaining grants to the unchanged common guard.
  const requiredTables = referenceTables(plan);
  const observedReferences = [];
  const ordinaryRows = rows.flatMap(row => {
    const grant = String(Object.values(row)[0]);
    const match = /^GRANT ([A-Z ,]+) ON ([^ ]+)( TO .+)$/i.exec(grant);
    const privileges = match?.[1].split(',').map(privilege => privilege.trim()).sort();
    if (!privileges?.includes('REFERENCES')) return [row];

    const [, , identifier, recipient] = match;
    const scope = identifier.replaceAll('`', '');
    const [schema, table, ...extra] = scope.split('.');
    check(schema === database && !extra.length && requiredTables.has(table) &&
      !/\bWITH\s+GRANT\s+OPTION\b|\bPROXY\b/i.test(grant), 'PRIVILEGIOS');
    observedReferences.push(`${privileges.join(',')} ON ${scope}`);
    const ordinary = privileges.filter(privilege => privilege !== 'REFERENCES');
    return ordinary.length ? [{ Grant: `GRANT ${ordinary.join(', ')} ON ${identifier}${recipient}` }] : [];
  });

  const approvedReferences = [];
  const ordinaryGrants = approvedGrants.flatMap(grant => {
    const [privileges, scope] = grant.split(' ON ');
    const names = privileges.split(',');
    if (!names.includes('REFERENCES')) return [grant];

    approvedReferences.push(grant);
    const ordinary = names.filter(privilege => privilege !== 'REFERENCES');
    return ordinary.length ? [`${ordinary.join(',')} ON ${scope}`] : [];
  });
  check(JSON.stringify(observedReferences.sort()) === JSON.stringify(approvedReferences.sort()), 'PRIVILEGIOS');
  verifyGrants(ordinaryRows, database, ordinaryGrants);
}

export async function runLocalBatch({ connection, plan, approval, audit }) {
  check(reviewed.has(approval), 'APROVACAO_PENDENTE');
  const { database, mode, grants } = approval;
  if (database === HML_DATABASE && mode === 'Aplicar') check(acceptedTest.has(approval), 'ACEITE_TESTE');
  const window = () => check(Date.now() < approval.until, 'JANELA');
  window();
  const identity = await verifySession(connection, database);
  const schemas = (await connection.query('SHOW DATABASES')).map(row => Object.values(row)[0]);
  check(schemas.includes(database) &&
    schemas.every(name => [database, 'information_schema', 'performance_schema'].includes(name)), 'ESCOPO_GRANTS');
  verifyLocalGrants(await connection.query('SHOW GRANTS FOR CURRENT_USER'), database, grants, plan);
  window();
  if (mode === 'Diagnosticar') {
    const observed = await currentHistory(connection);
    verifyHistory(observed.rows, plan, observed.exists);
    const tlsStatus = await connection.query("SHOW SESSION STATUS WHERE Variable_name IN ('Ssl_cipher', 'Ssl_version')");
    const tls = Object.fromEntries(tlsStatus.map(row => [row.Variable_name, row.Value]));
    return { migrations: observed.rows.length, tlsVersion: tls.Ssl_version, tlsCipher: tls.Ssl_cipher };
  }

  const lock = await acquireMigrationLock(connection, database);
  try {
    const session = async () => {
      const [owner] = await connection.query('SELECT IS_USED_LOCK(?) AS id', [lock]);
      check(String(owner.id) === String(identity) && String(await verifySession(connection, database)) === String(identity), 'SESSAO_LOCK');
    };
    const structure = async () => {
      const observed = await readStructureFingerprints(connection, database);
      check(observed.structure === approval.structureSha256 && observed.triggers === approval.triggersSha256, 'ESTRUTURA');
      return observed;
    };
    await session();
    const initial = await currentHistory(connection);
    if (mode === 'Verificar') {
      verifyHistory(initial.rows, plan, true);
      return { migrations: plan.length, ...await structure() };
    }

    check(!initial.exists, 'HISTORICO');
    window();
    audit({ state: 'history-start' });
    await connection.query(createHistory);
    for (const [position, file] of plan.entries()) {
      await session();
      window();
      const id = randomUUID();
      audit({ state: 'migration-start', name: file.name, sha256: file.sha256 });
      await connection.query('INSERT INTO _prisma_migrations (id, migration_name, checksum) VALUES (?, ?, ?)', [id, file.name, file.sha256]);
      for (const [step, statement] of file.statements.entries()) {
        window();
        audit({ state: 'statement-start', name: file.name, step: step + 1 });
        await connection.query(statement);
        audit({ state: 'statement-ok', name: file.name, step: step + 1 });
      }
      if (position === plan.length - 1) await structure();
      window();
      const updated = await connection.query(
        'UPDATE _prisma_migrations SET finished_at=CURRENT_TIMESTAMP(3), applied_steps_count=? WHERE id=? AND finished_at IS NULL',
        [file.statements.length, id],
      );
      check(updated.affectedRows === 1, 'HISTORICO_ESCRITA');
      audit({ state: 'migration-ok', name: file.name, sha256: file.sha256 });
    }
    verifyHistory((await currentHistory(connection)).rows, plan, true);
    return { migrations: plan.length };
  } finally {
    await connection.query('SELECT RELEASE_LOCK(?)', [lock]).catch(() => {});
  }
}

async function main() {
  let connection;
  let audit;
  try {
    const { values: { mode, database } } = parseArgs({ options: { mode: {type:'string'}, database: {type:'string'} } });
    const account = accountFor(database);
    check(['Planejar', 'Diagnosticar', 'Aplicar', 'Verificar'].includes(mode), 'MODO');
    check('mariadb@' + mariadb.version === CONNECTOR, 'CONECTOR');
    const plan = readPlan(readJson(manifest), source('../backend/prisma/migrations/'));
    const instructions = plan.reduce((sum, file) => sum + file.statements.length, 0);
    check(instructions === 198, 'INSTRUCOES');
    const context = operationContext();
    if (mode === 'Planejar') {
      console.log(JSON.stringify({ ...context, databases: expectedDatabases, database, instructions,
        referenceTables: [...referenceTables(plan)].sort(),
        migrations: plan.map(({name, sha256, statements}) => ({name, sha256, instructions: statements.length})) }, null, 2));
      return;
    }

    check(path.resolve(root).toLowerCase() === path.resolve('C:/Projetos/Fluxo-HML').toLowerCase() &&
      execFileSync('git', ['branch', '--show-current'], {cwd:root, encoding:'utf8', stdio:['ignore','pipe','pipe']}).trim() === 'homologacao', 'WORKTREE');
    const approvalFile = path.join(tls, 'alternativa-b-aprovacao.json');
    let record;
    try { record = JSON.parse(readLocalFile(approvalFile)); }
    catch { throw new MigrationError('APROVACAO_PENDENTE'); }
    // With a single joint record, the operator must verify both decisions in the official system before depositing it.
    validateLocalApproval(record, context, database, mode);
    const caFile = path.join(tls, 'ca.pem');
    context.caSha256 = hash(readLocalFile(caFile));
    const approval = validateLocalApproval(record, context, database, mode);
    if (database === HML_DATABASE && mode === 'Aplicar') {
      validateTestEvidence(record, context,
        readLocalFile(path.join(logs, 'alternativa-b-teste-validado.json')),
        readLocalFile(path.join(logs, 'alternativa-b-integracao.log')), approval);
    }

    check(realpathSync(logs).toLowerCase() === path.resolve(logs).toLowerCase(), 'CAMINHO');
    const auditFile = path.join(logs, 'alternativa-b-' + randomUUID() + '.jsonl');
    appendFileSync(auditFile, '', {flag:'wx', mode:0o600});
    audit = (event) => appendFileSync(auditFile, JSON.stringify({
      at: new Date().toISOString(), ticket: approval.ticket, database, mode,
      instanceId: HML_DB_SERVER_ID, routineSha256: context.routineSha256, ...event,
    }) + '\n', {flush:true});
    audit({state:'start'});

    const { password } = JSON.parse(readFileSync(0, 'utf8'));
    check(typeof password === 'string' && password.length > 0 && password.length <= 1024, 'CREDENCIAL');
    const url = `mysql://${account}:${encodeURIComponent(password)}@${HOST}:${PORT}/${database}`;
    const options = connectionOptions(url, database, {...process.env, DB_TRANSPORT:'tls', DB_TLS_CA_FILE:caFile});
    check(hash(readLocalFile(caFile)) === context.caSha256, 'CA_ALTERADA');
    connection = await mariadb.createConnection(options);
    const result = await runLocalBatch({connection, database, plan, approval, audit});
    audit({state:'ok', ...result});
    if (mode === 'Verificar' && database === HML_TEST_DATABASE) {
      const evidence = JSON.stringify({...context, database, ticket:approval.ticket, ...result}, null, 2) + '\n';
      const existingEvidence = path.join(logs, 'alternativa-b-teste-validado.json');
      try { appendFileSync(existingEvidence, evidence, {flag:'wx', flush:true, mode:0o600}); }
      catch (error) {
        if (error.code !== 'EEXIST' || readLocalFile(existingEvidence).toString('utf8') !== evidence) throw error;
      }
      console.log(JSON.stringify({ ...result, verificationSha256: hash(evidence) }));
    } else {
      console.log(JSON.stringify({database, mode, status:'ok', ...result}));
    }
  } catch (error) {
    const code = error instanceof MigrationError ? error.code : 'OPERACAO_RECUSADA';
    if (audit) {
      try { audit({state:'failed', code}); }
      catch { console.error('HML B: falha adicional na auditoria.'); }
    }
    console.error('HML B: ' + code);
    process.exitCode = 1;
  } finally {
    if (connection) await connection.end().catch(() => { process.exitCode = 1; });
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) await main();
