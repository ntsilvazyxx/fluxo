import { appendFileSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { randomUUID } from 'node:crypto';
import mariadb from 'mariadb';
import { HML_DB_SERVER_ID, HML_DB_DIRECTORY, HML_TEST_DATABASE } from '../backend/src/config/hml.js';
import { CONNECTOR, HOST, PORT, VERSION, MigrationError, accountFor, connectionOptions,
  hash, readPlan, runDatabaseMigration, verifyApproval } from './hml-migration-policy.mjs';

const here = new URL('./', import.meta.url);
const protectedDirectory = path.dirname(HML_DB_DIRECTORY);
const manifestPath = new URL('hml-migration-manifest.json', here);
const lockfile = new URL('../package-lock.json', here);
const sourceFiles = [import.meta.url, new URL('hml-migration-policy.mjs', here), manifestPath, lockfile,
  new URL('hml-migration-trust.json', here), new URL('../backend/src/config/hml.js', here),
  new URL('../backend/src/infrastructure/database/connection-policy.js', here),
  new URL('../backend/src/infrastructure/database/hml-schema.js', here)];
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
let audit;
let connection;
try {
  const { values } = parseArgs({ options: { mode: { type:'string' }, database: { type:'string' },
    approval: { type:'string' }, online: { type:'boolean' } } });
  const { mode, database } = values;
  const online = values.online || ['Executar', 'Verificar'].includes(mode);
  if (!['Planejar', 'Diagnostico', 'Executar', 'Verificar'].includes(mode) || (mode === 'Planejar' && online)) {
    throw new MigrationError('MODO');
  }
  const account = accountFor(database);
  if ('mariadb@' + mariadb.version !== CONNECTOR) throw new MigrationError('CONECTOR');
  const plan = readPlan(json(manifestPath), new URL('../backend/prisma/migrations/', here));
  const manifestSha256 = hash(readFileSync(manifestPath));
  const executorSha256 = hash(sourceFiles.map(file => hash(readFileSync(new URL(file)))).join('\n'));
  if (!online) {
    console.log(JSON.stringify({ mode, version:VERSION, connector:CONNECTOR, host:HOST, port:PORT, serverId:HML_DB_SERVER_ID,
      database, manifestSha256, executorSha256, migrations:plan.map(({name,sha256,statements}) => ({name,sha256,statements:statements.length})) }, null, 2));
  } else {
    const trust = json(new URL('hml-migration-trust.json', here));
    if (!values.approval || !trust.technical || !trust.operational) throw new MigrationError('APROVACAO_PENDENTE');
    const caPath = path.join(protectedDirectory, 'tls-staging', 'ca.pem');
    if (realpathSync(caPath).toLowerCase() !== caPath.toLowerCase()) throw new MigrationError('CA_CAMINHO');
    const caSha256 = hash(readFileSync(caPath));
    const envelope = json(values.approval);
    const approval = verifyApproval(envelope, trust, {
      version:VERSION, connector:CONNECTOR, host:HOST, port:PORT, instanceId:HML_DB_SERVER_ID, dataDirectory:HML_DB_DIRECTORY,
      database, mode, account, caSha256, manifestSha256, executorSha256,
    });
    if (mode === 'Executar' && database !== HML_TEST_DATABASE) {
      const evidence = path.join(protectedDirectory, 'logs', 'hml-test-acceptance.json');
      if (hash(readFileSync(evidence)) !== approval.testAcceptance) throw new MigrationError('ACEITE_TESTE');
    }
    const logs = path.join(protectedDirectory, 'logs');
    const auditFile = path.join(logs, 'migration-' + randomUUID() + '.jsonl');
    if (realpathSync(logs).toLowerCase() !== logs.toLowerCase()) throw new MigrationError('AUDITORIA_CAMINHO');
    appendFileSync(auditFile, '', {flag:'wx', mode:0o600});
    audit = (event) => appendFileSync(auditFile,
      JSON.stringify({ at:new Date().toISOString(), instanceId:HML_DB_SERVER_ID, database, mode, ticket:approval.ticket,
        manifestSha256, executorSha256, ...event }) + '\n', { flush:true });
    audit({state:'start'});
    const { password } = JSON.parse(readFileSync(0,'utf8'));
    if (typeof password !== 'string' || password.length < 24 || password.length > 1024) throw new MigrationError('CREDENCIAL');
    const url = `mysql://${account}:${encodeURIComponent(password)}@${HOST}:${PORT}/${database}`;
    const options = connectionOptions(url, database, { ...process.env, DB_TRANSPORT:'tls', DB_TLS_CA_FILE:caPath });
    connection = await mariadb.createConnection(options);
    const result = await runDatabaseMigration({connection,database,plan,approval,mode,audit});
    audit({state:'ok', ...result});
    console.log(JSON.stringify({mode, database, status:'ok', ...result}));
  }
} catch (error) {
  const code = error instanceof MigrationError ? error.code : 'OPERACAO_RECUSADA';
  if (audit) {
    try { audit({state:'failed', code}); } catch { console.error('HML: falha adicional ao gravar a auditoria.'); }
  }
  console.error(`HML: ${code}`);
  process.exitCode = 1;
} finally {
  if (connection) await connection.end().catch(() => { process.exitCode = 1; });
}
