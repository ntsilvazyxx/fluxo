import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDatabaseUrl } from '../infrastructure/database/connection-policy.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const worktree = path.basename(path.resolve(root)).toLowerCase() === 'fluxo-hml';

export const HML_DB_PORT = 3307;
export const HML_DB_SERVER_ID = 330700;
export const HML_DB_DIRECTORY = path.resolve(root, '.artifacts', 'hml-mariadb', 'data');
export const HML_DATABASE = 'seaf_gestao_hml';
export const HML_TEST_DATABASE = 'seaf_gestao_hml_test';
export const hmlActive = (environment = process.env) => worktree || environment.FLUXO_ENV === 'HML';

export class HmlGuardError extends Error {
  constructor(reason) { super(`HML bloqueada: ${reason}`); }
}

export const hmlError = (reason) => new HmlGuardError(reason);

export function validateHmlTarget(value, purpose, environment = process.env) {
  if (environment.FLUXO_ENV !== 'HML' || !['loopback', 'tls'].includes(environment.DB_TRANSPORT)) {
    throw hmlError('exige FLUXO_ENV=HML e transporte MariaDB explícito.');
  }
  if (environment.HML_DISCARDABLE_REF === '1') {
    if (environment.DB_TRANSPORT !== 'tls') throw hmlError('o runtime descartável exige TLS.');
    const discard = parseDatabaseUrl(value);
    if (discard.host !== '127.0.0.1' || discard.port !== HML_DB_PORT ||
        discard.database !== 'seaf_hml_ref_block02' || !['seaf_hml_ref_app_v2','seaf_hml_ref_app'].includes(discard.user) ||
        !discard.password) {
      throw hmlError('o runtime descartável exige seaf_hml_ref_app exclusivamente no seaf_hml_ref_block02.');
    }
    return discard;
  }
  const test = purpose === 'test';
  const database = test ? HML_TEST_DATABASE : HML_DATABASE;
  const user = test ? 'seaf_hml_test' : 'seaf_hml_app';
  const connection = parseDatabaseUrl(value);
  if (connection.host !== '127.0.0.1' || connection.port !== HML_DB_PORT ||
      connection.database !== database || connection.user !== user || !connection.password ||
      !['development', 'test'].includes(environment.NODE_ENV)) {
    throw hmlError(`destino exclusivo ${database} em 127.0.0.1:${HML_DB_PORT} com a conta dedicada.`);
  }
  return connection;
}

export function hmlStoragePath(kind) {
  const expected = path.join(root, '.artifacts', 'hml-storage', kind);
  // Reject junctions and symlinks, including on ancestor directories.
  let current = expected;
  for (;;) {
    try {
      if (path.normalize(realpathSync(current)).toLowerCase() !== path.normalize(current).toLowerCase()) {
        throw hmlError('o armazenamento não pode usar links ou junções.');
      }
      break;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const parent = path.dirname(current);
      if (parent === current) throw error;
      current = parent;
    }
  }
  return expected;
}

export function validateHmlApplication(environment = process.env) {
  if (!hmlActive(environment)) return;
  if (environment.HML_DISCARDABLE_REF === '1') {
    validateHmlTarget(environment.DATABASE_URL, 'application', environment);
    validateHmlTarget(environment.TEST_DATABASE_URL, 'test', environment);
  } else {
  validateHmlTarget(environment.DATABASE_URL, 'application', environment);
  validateHmlTarget(environment.TEST_DATABASE_URL, 'test', environment);
  }
  if (environment.PORT !== '3011' || environment.CORS_ORIGINS !== 'http://localhost:5174' ||
      environment.APP_BASE_URL !== 'http://localhost:5174' || environment.MAIL_ENABLED !== '0' ||
      environment.COOKIE_SECURE !== '0' ||
      environment.VITE_FLUXO_ENV !== 'HML' || environment.VITE_API_URL !== '/api/v1' ||
      environment.SEAF_LOCAL_API_PORT !== '3011' || environment.RUN_CHAT_REAL_HOMOLOGATION !== '0' ||
      !/^[0-9a-f]{64}$/i.test(environment.JWT_ACCESS_SECRET ?? '') ||
      !/^[0-9a-f]{64}$/i.test(environment.AUTH_DATA_ENCRYPTION_KEY ?? '') ||
      environment.JWT_ACCESS_SECRET === environment.AUTH_DATA_ENCRYPTION_KEY) {
    throw hmlError('revise as portas, origens, chaves, identificação e o simulador de e-mail.');
  }
  for (const kind of ['images', 'attachments', 'chat-attachments']) hmlStoragePath(kind);
}

export function assertHmlServer(server) {
  if (!server || Number(server.port) !== HML_DB_PORT || Number(server.instanceId) !== HML_DB_SERVER_ID ||
      server.bindAddress !== '127.0.0.1' || !/^10\.11\.\d+-MariaDB/.test(server.version ?? '') ||
      typeof server.dataDirectory !== 'string' ||
      path.resolve(server.dataDirectory).toLowerCase() !== HML_DB_DIRECTORY.toLowerCase()) {
    throw hmlError('a conexão não corresponde à instância MariaDB dedicada.');
  }
}

export async function verifyHmlIdentity(client, purpose) {
  const test = purpose === 'test';
  const database = test ? HML_TEST_DATABASE : HML_DATABASE;
  const user = test ? 'seaf_hml_test' : 'seaf_hml_app';
  const [server] = await client.$queryRaw`
    SELECT DATABASE() AS db, CURRENT_USER() AS principal, @@port AS port, VERSION() AS version,
      @@server_id AS instanceId, @@bind_address AS bindAddress, @@datadir AS dataDirectory`;
  assertHmlServer(server);
  if (server.db !== database || server.principal !== `${user}@127.0.0.1`) {
    throw hmlError('a conexão não corresponde ao banco e à conta autorizados.');
  }
  const visible = await client.$queryRaw`SHOW DATABASES`;
  if (visible.some(row => ![database, 'information_schema', 'performance_schema'].includes(Object.values(row)[0]))) {
    throw hmlError('a conta consegue ver outro schema; corrija a concessão antes de operar.');
  }
  const grants = await client.$queryRaw`SHOW GRANTS FOR CURRENT_USER`;
  const scope = `${database.replaceAll('_', '\\_')}.*`;
  const granted = new Set();
  for (const row of grants) {
    const grant = String(Object.values(row)[0]);
    const match = /^GRANT (.+?) ON (.+?) TO /i.exec(grant);
    if (!match || /WITH GRANT OPTION|PROXY/i.test(grant)) throw hmlError('privilégio inesperado.');
    if (match[1] === 'USAGE' && match[2] === '*.*') continue;
    const actual = match[2].replaceAll('`', '');
    if (![scope, scope.replaceAll('\\', '\\\\')].includes(actual)) throw hmlError('escopo de privilégio inesperado.');
    for (const privilege of match[1].split(',').map(value => value.trim().toUpperCase())) granted.add(privilege);
  }
  const expected = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];
  if (granted.size !== expected.length || expected.some(privilege => !granted.has(privilege))) {
    throw hmlError('a conta deve ter apenas SELECT, INSERT, UPDATE e DELETE no próprio banco.');
  }
  return server;
}
