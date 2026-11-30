import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { checkServerIdentity } from 'node:tls';

const errors = {
  DB_URL_MISSING: 'DATABASE_URL não foi definida.',
  DB_URL_PROTOCOL: 'DATABASE_URL deve utilizar o protocolo mysql://.',
  DB_URL_INVALID: 'DATABASE_URL inválida. Informe host e banco.',
  DB_URL_OPTIONS: 'Parâmetros e fragmentos da DATABASE_URL não são aceitos. Configure o transporte separadamente.',
  DB_TRANSPORT_INVALID: 'DB_TRANSPORT deve ser tls ou loopback.',
  DB_LOOPBACK_DENIED: 'O modo loopback exige desenvolvimento ou teste e destino literal 127.0.0.1 ou ::1.',
  DB_CA_MISSING: 'DB_TLS_CA_FILE é obrigatório no modo tls.',
  DB_CA_INVALID: 'Não foi possível carregar uma cadeia de CAs PEM válida.',
  DB_CA_CONFLICT: 'DB_TLS_CA_FILE não é aceito no modo loopback.',
  DB_TLS_OVERRIDE: 'Opções que desabilitam a validação TLS não são aceitas.',
  DB_NATIVE_BLOCKED: 'O cliente nativo só pode ser executado com a exceção de loopback explícita.',
  DB_MIGRATE_BLOCKED: 'Prisma Migrate bloqueado. TLS estrito e tratamento seguro da URL precisam de homologação.',
  DB_DIAGNOSTICS_DENIED: 'Desative a depuração Prisma para conectar ao banco.',
};

export class DatabasePolicyError extends Error {
  constructor(code) {
    super(errors[code]);
    this.code = code;
  }
}

export function parseDatabaseUrl(databaseUrl) {
  if (!databaseUrl) throw new DatabasePolicyError('DB_URL_MISSING');
  let parsed;
  try { parsed = new URL(databaseUrl); }
  catch { throw new DatabasePolicyError('DB_URL_INVALID'); }
  if (parsed.protocol !== 'mysql:') throw new DatabasePolicyError('DB_URL_PROTOCOL');
  if (parsed.href.includes('?') || parsed.href.includes('#')) throw new DatabasePolicyError('DB_URL_OPTIONS');
  if (!parsed.hostname || !parsed.pathname.slice(1) || parsed.port === '0') {
    throw new DatabasePolicyError('DB_URL_INVALID');
  }
  // Custom URL schemes keep IPv6 brackets, but the driver expects an IP without them.
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  try {
    return {
      host,
      port: Number(parsed.port || 3306),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: decodeURIComponent(parsed.pathname.slice(1)),
    };
  } catch { throw new DatabasePolicyError('DB_URL_INVALID'); }
}

function readCaBundle(path) {
  const pem = readFileSync(path, 'utf8').trim();
  const certificates = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) ?? [];
  if (!certificates.length || pem.replaceAll(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g, '').trim()) {
    throw new Error('Invalid CA bundle');
  }
  return certificates.map((certificate) => {
    const parsed = new X509Certificate(certificate);
    if (!parsed.ca) throw new Error('Expected a CA certificate');
    return parsed.toString();
  });
}

function transportPolicy(databaseUrl, environment) {
  const connection = parseDatabaseUrl(databaseUrl);
  const mode = environment.DB_TRANSPORT ?? 'tls';
  const nodeEnv = environment.NODE_ENV;
  if (environment.NODE_TLS_REJECT_UNAUTHORIZED === '0' ||
      Object.keys(environment).some((key) => /^(?:DB|DATABASE)_(?:TLS|SSL)_/.test(key) && key !== 'DB_TLS_CA_FILE')) {
    throw new DatabasePolicyError('DB_TLS_OVERRIDE');
  }
  // Prisma uses DEBUG for raw driver errors and SQL. TLS and net also support Node tracing.
  if ((environment.DEBUG ?? '').split(/[ ,]+/).some((pattern) => pattern && !pattern.startsWith('-')) ||
      /(?:^|[,\s])(?:net|tls|\*)(?:$|[,\s])/i.test(environment.NODE_DEBUG ?? '')) {
    throw new DatabasePolicyError('DB_DIAGNOSTICS_DENIED');
  }
  if (mode === 'loopback') {
    // Check the original authority before URL normalization (e.g. compressed IPv6).
    const authority = /^mysql:\/\/([^/?#]+)/i.exec(databaseUrl)?.[1].split('@').at(-1);
    if (!['development', 'test'].includes(nodeEnv) || !['127.0.0.1', '::1'].includes(connection.host) ||
        !/^(?:127\.0\.0\.1|\[::1\])(?::[0-9]+)?$/.test(authority ?? '')) {
      throw new DatabasePolicyError('DB_LOOPBACK_DENIED');
    }
    if (environment.DB_TLS_CA_FILE !== undefined) throw new DatabasePolicyError('DB_CA_CONFLICT');
  } else if (mode !== 'tls') {
    throw new DatabasePolicyError('DB_TRANSPORT_INVALID');
  }
  return { connection, mode };
}

export function buildDatabaseConnection(databaseUrl, environment = process.env, loadCa = readCaBundle) {
  const { connection, mode } = transportPolicy(databaseUrl, environment);
  const base = { ...connection, permitRedirect: false };
  if (mode === 'loopback') return { ...base, ssl: false };
  if (!environment.DB_TLS_CA_FILE?.trim()) throw new DatabasePolicyError('DB_CA_MISSING');
  let ca;
  try {
    ca = loadCa(environment.DB_TLS_CA_FILE);
    if (!Array.isArray(ca) || ca.length === 0) throw new Error('Empty CA bundle');
  } catch { throw new DatabasePolicyError('DB_CA_INVALID'); }
  return {
    ...base,
    ssl: {
      ca,
      rejectUnauthorized: true,
      minVersion: 'TLSv1.2',
      // The driver wraps an existing socket. Give Node the identity for the TLS handshake too.
      host: connection.host,
      ...(!isIP(connection.host) && { servername: connection.host }),
      checkServerIdentity: (_name, certificate) => checkServerIdentity(connection.host, certificate),
    },
  };
}

export function nativeLoopbackConnection(databaseUrl, environment = process.env) {
  const { connection, mode } = transportPolicy(databaseUrl, environment);
  if (mode !== 'loopback') throw new DatabasePolicyError('DB_NATIVE_BLOCKED');
  return connection;
}

export function blockPrismaMigrate() {
  throw new DatabasePolicyError('DB_MIGRATE_BLOCKED');
}

export function assertOfflinePrismaConfig(args = process.argv.slice(2)) {
  const offline = ['generate', 'validate', 'format', 'version', '--version', '-v', 'help', '--help', '-h'];
  if (args.some((arg) => arg === '--sql' || arg.startsWith('--sql=')) || (args.length && !offline.includes(args[0]))) {
    blockPrismaMigrate();
  }
}

export function reportDatabaseFailure(label, error, write = console.error) {
  const policyError = error instanceof DatabasePolicyError;
  write(label, policyError ? errors[error.code] : 'Falha na operação de banco. Consulte o procedimento S07.');
}

export async function runDatabaseCommand(label, command) {
  try { await command(); }
  catch (error) {
    reportDatabaseFailure(label, error);
    process.exitCode = 1;
  }
}
