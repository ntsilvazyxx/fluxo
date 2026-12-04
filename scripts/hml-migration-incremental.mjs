import { appendFileSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import mariadb from 'mariadb';
import { HML_DATABASE, HML_TEST_DATABASE, HML_DB_DIRECTORY, HML_DB_SERVER_ID } from '../backend/src/config/hml.js';
import { accountFor, acquireMigrationLock, connectionOptions, CONNECTOR, hash, HOST, MigrationError, PORT,
  readStructureFingerprints, verifyGrants, verifySession } from './hml-migration-policy.mjs';
import { appliedPrefix, check, isHash, loadIncrementalPlan, manifestUrl, version } from './hml-incremental-plan.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dbRoot = dirname(HML_DB_DIRECTORY);
const paths = (file) => new URL(file, import.meta.url);
const modes = ['Diagnosticar', 'Aplicar', 'Verificar'];
const databases = [HML_TEST_DATABASE, HML_DATABASE];
const present = (value) => typeof value === 'string' && value.trim().length > 0;
const operationContext = (plan) => ({
  version, connector: CONNECTOR, host: HOST, port: PORT, serverId: HML_DB_SERVER_ID, dataDirectory: HML_DB_DIRECTORY,
  manifestSha256: plan.manifestSha256,
  routineSha256: hash([
    import.meta.url, paths('hml-incremental-plan.mjs'), manifestUrl, paths('hml-migration-policy.mjs'),
    paths('../backend/src/config/hml.js'), paths('../backend/src/infrastructure/database/connection-policy.js'),
    paths('../backend/src/infrastructure/database/hml-schema.js'), paths('../backend/src/infrastructure/database/hml-schema-versioned.js'),
    paths('../package-lock.json'),
  ].map((url) => hash(readFileSync(new URL(url)))).join('\n')),
});

function readProtected(file) {
  check(realpathSync(file).toLowerCase() === resolve(file).toLowerCase() && lstatSync(file).isFile(), 'CAMINHO');
  return readFileSync(file);
}

export function minimumGrants(database, pending) {
  accountFor(database);
  const escaped = database.replaceAll('_', '\\_');
  const tables = [...new Set(pending.flatMap((migration) => migration.referenceTables))].sort();
  return [
    `SELECT,TRIGGER ON ${escaped}.*`,
    `INSERT,UPDATE ON ${database}._prisma_migrations`,
    ...[...new Set(pending.flatMap((migration) => migration.createTables))].map((table) => `CREATE ON ${database}.${table}`),
    ...tables.map((table) => `REFERENCES ON ${database}.${table}`),
  ].sort();
}

export function verifyIncrementalGrants(rows, database, grants, pending) {
  const required = minimumGrants(database, pending);
  check(Array.isArray(grants) && JSON.stringify([...grants].sort()) === JSON.stringify(required), 'PRIVILEGIOS');
  const references = [];
  const ordinary = rows.flatMap((row) => {
    const grant = String(Object.values(row)[0]);
    const match = /^GRANT ([A-Z ,]+) ON ([^ ]+)( TO .+)$/i.exec(grant);
    if (!match || !match[1].split(',').some((name) => name.trim().toUpperCase() === 'REFERENCES')) return [row];
    check(!/WITH\s+GRANT\s+OPTION|PROXY/i.test(grant), 'PRIVILEGIOS');
    const names = match[1].split(',').map((name) => name.trim()).sort();
    const scope = match[2].replaceAll('`', '');
    references.push(`REFERENCES ON ${scope}`);
    const other = names.filter((name) => name !== 'REFERENCES');
    return other.length ? [{ Grant: `GRANT ${other.join(', ')} ON ${match[2]}${match[3]}` }] : [];
  });
  check(JSON.stringify(references.sort()) === JSON.stringify(required.filter((grant) => grant.startsWith('REFERENCES'))), 'PRIVILEGIOS');
  verifyGrants(ordinary, database, required.filter((grant) => !grant.startsWith('REFERENCES')));
}

const reviewed = new WeakSet();
export function reviewApproval(record, context, plan, database, mode, evidence, now = Date.now()) {
  accountFor(database);
  check(modes.includes(mode), 'MODO');
  check(record?.status === 'aprovado' && record.dba?.decision === 'aprovado' && record.operation?.decision === 'aprovado' &&
    /^[a-z\d._-]{1,80}$/i.test(record.ticket ?? '') &&
    [record.dba?.name, record.operation?.name, record.dba?.reference, record.operation?.reference, record.operator,
      record.tlsEvidence, record.recovery, record.revocation].every(present) &&
    Object.entries(context).every(([key, value]) => record[key] === value), 'APROVACAO_PENDENTE');
  const until = Date.parse(record.until);
  check(Date.parse(record.from) <= now && now < until, 'JANELA');
  const target = record.targets?.[database];
  check(target?.account === accountFor(database) && target.modes?.includes(mode) && isHash(target.triggersSha256) &&
    Number.isInteger(target.fromMigrations) && target.fromMigrations >= plan.baseline.migrations &&
    target.fromMigrations < plan.files.length, 'ESCOPO_APROVACAO');
  const references = target.structures;
  check(references && Object.keys(references).length === plan.files.length - target.fromMigrations + 1 &&
    plan.files.slice(target.fromMigrations - 1).every((_migration, index) => isHash(references[target.fromMigrations + index])) &&
    (target.fromMigrations !== plan.baseline.migrations || references[target.fromMigrations] === plan.baseline.structureSha256), 'ESTRUTURA_APROVADA');
  check(JSON.stringify([...(target.grants ?? [])].sort()) === JSON.stringify(minimumGrants(database, plan.files.slice(target.fromMigrations))), 'PRIVILEGIOS');
  if (database === HML_DATABASE && mode === 'Aplicar') {
    const acceptance = record.testAcceptance;
    check(acceptance?.status === 'aceito' && present(acceptance.reference) &&
      evidence?.verification && evidence?.integration && hash(evidence.verification) === acceptance.verificationSha256 &&
      hash(evidence.integration) === acceptance.integrationSha256, 'ACEITE_TESTE');
    const verified = JSON.parse(evidence.verification);
    check(verified.database === HML_TEST_DATABASE && verified.ticket === record.ticket && verified.migrations === plan.files.length &&
      Object.entries(context).every(([key, value]) => verified[key] === value) &&
      verified.triggers === record.targets[HML_TEST_DATABASE]?.triggersSha256 &&
      verified.structure === record.targets[HML_TEST_DATABASE]?.structures?.[plan.files.length] &&
      evidence.integration.toString('utf8').split(/\r?\n/).some((line) => line.trim() === 'Integração concluída.'), 'ACEITE_TESTE');
  }
  const approval = Object.freeze({ ticket: record.ticket, database, mode, until, ...context,
    fromMigrations: target.fromMigrations, triggersSha256: target.triggersSha256,
    structures: Object.freeze({ ...references }), grants: Object.freeze([...target.grants]) });
  reviewed.add(approval);
  return approval;
}

export async function runIncrementalBatch({ connection, plan, approval, audit, clock = Date.now }) {
  check(reviewed.has(approval) && approval.manifestSha256 === plan.manifestSha256, 'APROVACAO_PENDENTE');
  const { database, mode, fromMigrations, grants, structures } = approval;
  const pending = plan.files.slice(fromMigrations);
  const window = () => check(clock() < approval.until, 'JANELA');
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
      verifyIncrementalGrants(await connection.query('SHOW GRANTS FOR CURRENT_USER'), database, grants, pending);
      window();
    };
    const history = async () => appliedPrefix(await connection.query(
      'SELECT migration_name, checksum, finished_at, rolled_back_at, applied_steps_count FROM _prisma_migrations ORDER BY started_at, migration_name',
    ), plan);
    const verifyStructure = async (position) => {
      const observed = await readStructureFingerprints(connection, database);
      check(observed.structure === structures[position] && observed.triggers === approval.triggersSha256, 'ESTRUTURA');
      return observed;
    };
    await guard();
    const applied = await history();
    if (mode === 'Aplicar') check(applied === fromMigrations, 'ORIGEM');
    if (mode === 'Verificar') check(applied === plan.files.length, 'HISTORICO');
    const initial = await verifyStructure(applied);
    if (mode !== 'Aplicar') return { migrations: applied, pending: plan.files.length - applied, ...initial };

    let position = applied;
    for (const migration of pending) {
      await guard();
      const id = randomUUID();
      audit({ state: 'migration-start', name: migration.name, sha256: migration.sha256 });
      await connection.query('INSERT INTO _prisma_migrations (id, migration_name, checksum) VALUES (?, ?, ?)', [id, migration.name, migration.sha256]);
      for (const [step, statement] of migration.statements.entries()) {
        window();
        audit({ state: 'statement-start', name: migration.name, step: step + 1 });
        await connection.query(statement);
        audit({ state: 'statement-ok', name: migration.name, step: step + 1 });
      }
      await guard();
      await verifyStructure(++position);
      window();
      const result = await connection.query(
        'UPDATE _prisma_migrations SET finished_at=CURRENT_TIMESTAMP(3), applied_steps_count=? WHERE id=? AND finished_at IS NULL',
        [migration.statements.length, id],
      );
      check(result.affectedRows === 1, 'HISTORICO_ESCRITA');
      audit({ state: 'migration-ok', name: migration.name, sha256: migration.sha256 });
    }
    const migrations = await history();
    check(migrations === plan.files.length, 'HISTORICO');
    return { migrations, ...await verifyStructure(migrations) };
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
    const plan = loadIncrementalPlan();
    const context = operationContext(plan);
    if (mode === 'Planejar') {
      const pending = plan.files.slice(plan.baseline.migrations);
      console.log(JSON.stringify({ ...context, baseline: plan.baseline, pending: pending.map(({ statements, ...file }) => ({
        ...file, instructions: statements.length,
      })), grants: databases.map((name) => ({ database: name, account: accountFor(name), grants: minimumGrants(name, pending) })) }, null, 2));
      return;
    }
    check(modes.includes(mode) && resolve(root).toLowerCase() === resolve('C:/Projetos/Fluxo-HML').toLowerCase() &&
      execFileSync('git', ['branch', '--show-current'], { cwd: root, encoding: 'utf8' }).trim() === 'homologacao', 'WORKTREE');
    const tls = join(dbRoot, 'tls-staging');
    const logs = join(dbRoot, 'logs');
    const ca = join(tls, 'ca.pem');
    context.caSha256 = hash(readProtected(ca));
    const record = JSON.parse(readProtected(join(tls, 'alternativa-b-1.1.0-aprovacao.json')));
    const evidence = database === HML_DATABASE && mode === 'Aplicar' ? {
      verification: readProtected(join(logs, 'alternativa-b-1.1.0-teste-validado.json')),
      integration: readProtected(join(logs, 'alternativa-b-1.1.0-integracao.log')),
    } : undefined;
    const approval = reviewApproval(record, context, plan, database, mode, evidence);
    check(realpathSync(logs).toLowerCase() === resolve(logs).toLowerCase(), 'CAMINHO');
    const auditFile = join(logs, `alternativa-b-1.1.0-${randomUUID()}.jsonl`);
    appendFileSync(auditFile, '', { flag: 'wx', mode: 0o600 });
    audit = (event) => appendFileSync(auditFile, JSON.stringify({
      at: new Date().toISOString(), ...context, ticket: approval.ticket, database, mode, ...event,
    }) + '\n', { flush: true });
    audit({ state: 'start' });
    const { password } = JSON.parse(readFileSync(0, 'utf8'));
    check(present(password) && password.length <= 1024, 'CREDENCIAL');
    const options = connectionOptions(`mysql://${account}:${encodeURIComponent(password)}@${HOST}:${PORT}/${database}`,
      database, { ...process.env, DB_TRANSPORT: 'tls', DB_TLS_CA_FILE: ca });
    check(hash(readProtected(ca)) === context.caSha256 && Date.now() < approval.until, 'CA_OU_JANELA');
    connection = await mariadb.createConnection(options);
    const result = await runIncrementalBatch({ connection, plan, approval, audit });
    audit({ state: 'ok', ...result });
    if (mode === 'Verificar' && database === HML_TEST_DATABASE) {
      const contents = JSON.stringify({ ...context, database, ticket: approval.ticket, ...result }, null, 2) + '\n';
      const filename = join(logs, 'alternativa-b-1.1.0-teste-validado.json');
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
      catch { console.error('Falha adicional na auditoria da B-1.1.0.'); }
    }
    console.error('HML B-1.1.0: ' + code);
    process.exitCode = 1;
  } finally {
    if (connection) await connection.end().catch(() => { process.exitCode = 1; });
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) await main();
