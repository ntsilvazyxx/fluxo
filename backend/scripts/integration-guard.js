import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { HML_DB_PORT, HML_TEST_DATABASE, validateHmlTarget } from '../src/config/hml.js';
import { hmlStructureDigest } from '../src/infrastructure/database/hml-schema.js';
import { validateHmlSchema } from '../src/infrastructure/database/hml-schema-versioned.js';

export const PRESERVED_INTEGRATION_DATABASE = 'seaf_gestao_integration';
export const WRITABLE_INTEGRATION_DATABASE = 'seaf_gestao_integration_2';
export const ISOLATED_TEST_V21_DATABASE = 'seaf_gestao_test_v21';
export const ISOLATED_TEST_V22_DATABASE = 'seaf_gestao_test_v22';
const isolatedDatabases = [ISOLATED_TEST_V21_DATABASE, ISOLATED_TEST_V22_DATABASE];
export const INTEGRATION_DATABASES = Object.freeze([PRESERVED_INTEGRATION_DATABASE, WRITABLE_INTEGRATION_DATABASE]);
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
const EXPECTED_V21_STRUCTURE = '64263e75f525d2fda5df3da52db4f2206be6f74a461ca582bd265dc46f6bef2b';
const EXPECTED_V22_STRUCTURE = 'cfe1a6ac05d1fd977b0d592741b08c6dd5e8a1b968a4f624b5a93f515f07e118';
const M22_NAME = '20261207150000_universal_diligence_rule_sets';
const M22_CHECKSUM = 'b16fd983f9f3825f98df773041eb86e1b06a89fe2a6cfccb0ba971fab06610d0';
export const MIGRATION_NAMES = [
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
];
export class IntegrationGuardError extends Error {}
const fail = (message) => { throw new IntegrationGuardError(`Integração bloqueada: ${message}`); };
const forbiddenDatabaseNames = (probeId) => [
  `test_${probeId}`,
  `seaf_guard_unauthorized_${probeId}`,
];

function mariaDbErrorNumber(error) {
  const pending = [error];
  const visited = new Set();
  while (pending.length) {
    const current = pending.pop();
    if (!current || typeof current !== 'object' || visited.has(current)) continue;
    visited.add(current);

    for (const value of [current.errno, current.originalCode, current.code]) {
      if (value === 1044 || value === '1044' || value === 'ER_DBACCESS_DENIED_ERROR') return 1044;
      if (value === 1049 || value === '1049' || value === 'ER_BAD_DB_ERROR') return 1049;
    }

    for (const key of ['cause', 'meta', 'driverAdapterError', 'originalError', 'error']) {
      if (current[key] && typeof current[key] === 'object') pending.push(current[key]);
    }
  }
  return null;
}

async function probeDatabaseUrl(databaseUrl, databaseName) {
  const [{ default: mariadb }, { buildDatabaseConnection }] = await Promise.all([
    import('mariadb'),
    import('../src/infrastructure/database/connection-policy.js'),
  ]);
  const connection = await mariadb.createConnection({
    ...buildDatabaseConnection(databaseUrl),
    connectTimeout: 5_000,
  });
  try {
    const [row] = await connection.query('SELECT DATABASE() AS db');
    if (row?.db !== databaseName) throw new Error('O servidor selecionou um schema diferente do probe.');
  } finally {
    await connection.end();
  }
}

export async function verifyNoUnexpectedDatabaseAccess(databaseUrl, probeDatabase) {
  const probeId = randomUUID().replaceAll('-', '');
  for (const databaseName of forbiddenDatabaseNames(probeId)) {
    let probeError;
    const probeUrl = new URL(databaseUrl);
    probeUrl.pathname = `/${databaseName}`;
    try {
      await probeDatabase(probeUrl.href, databaseName);
    } catch (error) {
      probeError = error;
    }

    if (!probeError) fail(`a conta de integração acessa o banco não autorizado ${databaseName}.`);
    const errorNumber = mariaDbErrorNumber(probeError);
    if (errorNumber === 1044) continue;
    if (errorNumber === 1049) {
      fail(`o probe de ${databaseName} retornou 1049; o banco pode não existir apesar de a conta ter passado pela verificação de acesso.`);
    }
    fail(`o probe de ${databaseName} falhou com erro inesperado; acesso não autorizado não pôde ser descartado.`);
  }
}

export function selectedIntegrationDatabase(environment) {
  const name = environment.INTEGRATION_DATABASE_NAME;
  if (name === HML_TEST_DATABASE) {
    validateHmlTarget(environment.TEST_DATABASE_URL, 'test', environment);
    return name;
  }
  if (isolatedDatabases.includes(name)) {
    if (environment.DB_TRANSPORT !== 'tls') fail('o destino isolado exige DB_TRANSPORT=tls.');
    const u = target(environment.TEST_DATABASE_URL, name);
    const user = decodeURIComponent(u.username).toLowerCase();
    if (user === 'root' || (name === ISOLATED_TEST_V22_DATABASE && user !== 'seaf_v22_run')) fail('conta não autorizada no destino isolado.');
    return name;
  }
  if (!INTEGRATION_DATABASES.includes(name)) fail('INTEGRATION_DATABASE_NAME deve selecionar explicitamente um dos dois nomes autorizados.');
  return name;
}
function target(value, selectedName) {
  let url;
  try { url = new URL(value); } catch { fail('URL explícita inválida.'); }
  const port = selectedName === HML_TEST_DATABASE ? HML_DB_PORT : selectedName === ISOLATED_TEST_V22_DATABASE ? 3313 : 3306;
  if (url.protocol !== 'mysql:' || url.hostname !== '127.0.0.1' || url.port !== String(port) || url.pathname !== `/${selectedName}` || url.search || url.hash || !url.username) {
    fail(`destino exclusivo ${selectedName} em 127.0.0.1:${port}, sem parâmetros adicionais.`);
  }
  return url;
}
export function validateIntegrationEnvironment(environment) {
  if (environment.RUN_DATABASE_INTEGRATION !== '1') fail('exige RUN_DATABASE_INTEGRATION=1 explícito.');
  const selectedName = selectedIntegrationDatabase(environment);
  if (selectedName === HML_TEST_DATABASE) validateHmlTarget(environment.DATABASE_URL, 'test', environment);
  const database = target(environment.DATABASE_URL, selectedName);
  const test = target(environment.TEST_DATABASE_URL, selectedName);
  if (database.href !== test.href) fail('DATABASE_URL e TEST_DATABASE_URL devem ser idênticas.');
  return database.href;
}
export function writableIntegrationDatabase(environment) {
  validateIntegrationEnvironment(environment);
  const name = selectedIntegrationDatabase(environment);
  if (name === PRESERVED_INTEGRATION_DATABASE) fail('primeira campanha preservada; escrita e reutilização de seaf_gestao_integration proibidas.');
  return name;
}
export function expectedMigrations() {
  return MIGRATION_NAMES.map((name) => ({ name, checksum: createHash('sha256').update(readFileSync(fileURLToPath(new URL(`../prisma/migrations/${name}/migration.sql`, import.meta.url)))).digest('hex') }));
}
export async function validateIntegrationConnection(client, migrations = expectedMigrations(), selectedName) {
  selectedIntegrationDatabase({ INTEGRATION_DATABASE_NAME: selectedName });
  const [server] = await client.$queryRawUnsafe('SELECT DATABASE() AS db, VERSION() AS version, @@port AS port');
  if (server?.db !== selectedName || Number(server.port) !== 3306 || !/^10\.11\.\d+-MariaDB/.test(server.version ?? '')) fail('a conexão real não corresponde ao destino e versão autorizados.');

  const ALLOWED_METADATA_SCHEMAS = new Set(['information_schema', 'performance_schema']);
  const databases = await client.$queryRawUnsafe('SHOW DATABASES');
  const visible = databases.map((row) => Object.values(row)[0]);
  for (const name of visible) {
    if (name !== selectedName && !ALLOWED_METADATA_SCHEMAS.has(name)) {
      fail(`schema não autorizado visível na conexão: "${name}". Acesso permitido exclusivamente ao banco descartável "${selectedName}" e metadados do servidor.`);
    }
  }
  const history = await client.$queryRawUnsafe('SELECT migration_name AS name, checksum, finished_at AS finished, rolled_back_at AS rolledBack FROM _prisma_migrations ORDER BY migration_name');
  if (history.length !== migrations.length || migrations.length !== 11) fail('histórico deve conter exatamente as onze migrações autorizadas.');
  for (const migration of migrations) {
    const row = history.find((item) => item.name === migration.name);
    if (!row?.finished || row.rolledBack || row.checksum !== migration.checksum) fail('histórico de migrações incompleto, divergente ou com falha.');
  }
  // Fail closed: the test account cannot have global/other-schema privileges,
  // roles, GRANT OPTION or DDL. Provisioning/migrations use a separate account.
  const grants = await client.$queryRawUnsafe('SHOW GRANTS FOR CURRENT_USER');
  let writable = false;
  for (const row of grants) for (const grant of Object.values(row)) {
    const match = /^GRANT (.+?) ON (.+?) TO /i.exec(String(grant));
    if (!match || /WITH GRANT OPTION|PROXY/i.test(grant)) fail('privilégios não restritos ao banco de integração.');
    if (match[1] === 'USAGE' && match[2] === '*.*') continue;
    const scope = match[2].replaceAll('`', '');
    const literalScope = `${selectedName.replaceAll('_', '\\_')}.*`;
    // SHOW GRANTS may quote the escape itself. Neither form may use bare '_' or '%'.
    if (![literalScope, literalScope.replaceAll('\\', '\\\\')].includes(scope)) fail('conta possui acesso a outro banco, escopo não literal ou privilégios globais.');
    const privileges = match[1].split(',').map((value) => value.trim().toUpperCase());
    if (privileges.some((privilege) => !['SELECT', 'INSERT', 'UPDATE', 'DELETE'].includes(privilege))) fail('conta de testes possui DDL ou privilégio inesperado.');
    writable ||= ['INSERT', 'UPDATE', 'DELETE'].every((privilege) => privileges.includes(privilege)) && privileges.includes('SELECT');
  }
  if (!writable) fail('conta precisa de SELECT/INSERT/UPDATE/DELETE exclusivamente no banco descartável.');
  return { database: server.db, version: server.version, migrations: history.length };
}
export async function openGuardedIntegration({ environment = process.env, connect, migrations, probeDatabase = probeDatabaseUrl } = {}) {
  const url = validateIntegrationEnvironment(environment); // Never connect before this check.
  if (!connect) {
    const { createPrismaClient } = await import('../src/infrastructure/database/prisma.js');
    connect = (value) => createPrismaClient(value, { hmlTest: environment.INTEGRATION_DATABASE_NAME === HML_TEST_DATABASE });
  }
  const client = await connect(url);
  try {
    const database = selectedIntegrationDatabase(environment);
    if (database === HML_TEST_DATABASE) {
      await validateHmlSchema(client, 'test');
      for (const protectedName of ['seaf_gestao_dev', 'seaf_gestao_functional', 'seaf_gestao_test', 'seaf_chat_homologation', 'seaf_gestao_hml']) {
        const protectedUrl = new URL(url);
        protectedUrl.pathname = '/' + protectedName;
        try { await probeDatabase(protectedUrl.href, protectedName); }
        catch (error) {
          if (mariaDbErrorNumber(error) === 1044) continue;
          fail('não foi possível confirmar a recusa de acesso ao schema ' + protectedName + '.');
        }
        fail('a conta de HML tem acesso ao schema ' + protectedName + '.');
      }
    } else if (isolatedDatabases.includes(database)) {
      const v22 = database === ISOLATED_TEST_V22_DATABASE;
      const [server] = await client.$queryRawUnsafe(v22
        ? 'SELECT DATABASE() AS db, VERSION() AS version, @@port AS port, CURRENT_USER() AS principal, @@server_id AS serverId, @@bind_address AS bindAddress, @@datadir AS datadir'
        : 'SELECT DATABASE() AS db, VERSION() AS version, @@port AS port, CURRENT_USER() AS principal');
      if (server?.db !== database || Number(server.port) !== (v22 ? 3313 : 3306) ||
          !/^10\.11\.\d+-MariaDB/.test(server.version ?? '') || String(server.principal).startsWith('root@') ||
          (v22 && (Number(server.serverId) !== 331300 || server.bindAddress !== '127.0.0.1' ||
            server.principal !== 'seaf_v22_run@127.0.0.1' ||
            !/^C:[\\/]Projetos[\\/]Fluxo-Backups-3306[\\/]m22-original-\d{8}-\d{6}[\\/]testes-3313[\\/]data[\\/]$/i.test(server.datadir)))) {
        fail('a conexão isolada não corresponde ao destino, versão ou conta dedicada.');
      }
      const sslRows = await client.$queryRawUnsafe("SHOW SESSION STATUS WHERE Variable_name IN ('Ssl_version','Ssl_cipher')");
      const ssl = Object.fromEntries(sslRows.map((r) => [r.Variable_name, r.Value]));
      if (!/^TLSv1\.[23]$/.test(ssl.Ssl_version ?? '') || !ssl.Ssl_cipher) fail('sessão TLS obrigatória não confirmada em seaf_gestao_test_v21.');
      const databases = await client.$queryRawUnsafe('SHOW DATABASES');
      for (const name of databases.map((row) => Object.values(row)[0])) {
        if (name !== database && !['information_schema', 'performance_schema'].includes(name)) {
          fail(`schema não autorizado visível no destino isolado: "${name}".`);
        }
      }
      const history = await client.$queryRawUnsafe('SELECT migration_name AS name, checksum, finished_at AS finished, rolled_back_at AS rolledBack FROM _prisma_migrations ORDER BY migration_name');
      if (history.length !== MIGRATION_NAMES_21.length + Number(v22)) fail('contagem de migrações divergente no destino isolado.');
      for (const name of MIGRATION_NAMES_21) {
        const expected = createHash('sha256').update(readFileSync(fileURLToPath(new URL(`../prisma/migrations/${name}/migration.sql`, import.meta.url)))).digest('hex');
        const row = history.find((item) => item.name === name);
        if (!row?.finished || row.rolledBack || row.checksum !== expected) fail(`migração divergente em seaf_gestao_test_v21: ${name}.`);
      }
      if (v22) {
        const m22 = history.find((item) => item.name === M22_NAME);
        if (!m22?.finished || m22.rolledBack || m22.checksum !== M22_CHECKSUM) fail('migração M22 divergente no destino isolado.');
      }
      const digest = await hmlStructureDigest(client);
      if (digest !== (v22 ? EXPECTED_V22_STRUCTURE : EXPECTED_V21_STRUCTURE)) fail('assinatura estrutural divergente no destino isolado.');
      const grants = await client.$queryRawUnsafe('SHOW GRANTS FOR CURRENT_USER');
      let writable = false;
      for (const row of grants) for (const grant of Object.values(row)) {
        const match = /^GRANT (.+?) ON (.+?) TO /i.exec(String(grant));
        if (!match || /WITH GRANT OPTION|PROXY/i.test(grant)) fail('privilégios não restritos em seaf_gestao_test_v21.');
        if (match[1] === 'USAGE' && match[2] === '*.*') {
          if (v22 && !/\bREQUIRE SSL$/i.test(grant)) fail('a conta V22 precisa de REQUIRE SSL.');
          continue;
        }
        const scope = match[2].replaceAll('`', '');
        const literalScope = `${database.replaceAll('_', '\\_')}.*`;
        if (![literalScope, literalScope.replaceAll('\\', '\\\\')].includes(scope)) fail('conta de seaf_gestao_test_v21 com escopo fora do schema.');
        const privileges = match[1].split(',').map((v) => v.trim().toUpperCase());
        if (privileges.some((p) => !['SELECT', 'INSERT', 'UPDATE', 'DELETE'].includes(p))) fail('conta de seaf_gestao_test_v21 possui DDL inesperado.');
        writable ||= ['SELECT', 'INSERT', 'UPDATE', 'DELETE'].every((p) => privileges.includes(p));
      }
      if (!writable) fail('conta de seaf_gestao_test_v21 precisa apenas de DML.');
      for (const protectedName of ['seaf_gestao_functional', 'seaf_gestao_test', 'seaf_gestao_recovery', 'proleite', 'seaf_gestao_dev', 'seaf_chat_homologation', ...(v22 ? [ISOLATED_TEST_V21_DATABASE] : [])]) {
        const protectedUrl = new URL(url);
        protectedUrl.pathname = '/' + protectedName;
        try { await probeDatabase(protectedUrl.href, protectedName); }
        catch (error) {
          if (mariaDbErrorNumber(error) === 1044) continue;
          fail('não foi possível confirmar recusa ao schema ' + protectedName + '.');
        }
        fail('conta de seaf_gestao_test_v21 acessou o schema protegido ' + protectedName + '.');
      }
    } else {
      await validateIntegrationConnection(client, migrations, database);
    }
    await verifyNoUnexpectedDatabaseAccess(url, probeDatabase);
    return client;
  }
  catch (error) { await client.$disconnect(); throw error; }
}
