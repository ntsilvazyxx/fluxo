import assert from 'node:assert/strict';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import { test } from 'node:test';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { createApp } from '../../src/app.js';
import {
  assertOfflinePrismaConfig, buildDatabaseConnection, nativeLoopbackConnection, reportDatabaseFailure,
} from '../../src/infrastructure/database/connection-policy.js';
import { createDatabaseRuntime, probeDatabase } from '../../src/infrastructure/database/readiness.js';

const remote = 'mysql://fake-user:fake-password@db.example.test:3306/fiction';
const local = 'mysql://fake-user:fake-password@127.0.0.1:3306/fiction';
const tlsEnv = { NODE_ENV: 'production', DB_TLS_CA_FILE: 'fictitious-ca.pem' };
const localEnv = { NODE_ENV: 'test', DB_TRANSPORT: 'loopback' };
const ca = ['fictitious CA returned by the test double'];

test('exige TLS explícito, cadeia estrita e identidade do host em DNS e IP', () => {
  const opts = buildDatabaseConnection(remote, tlsEnv, (path) => {
    assert.equal(path, tlsEnv.DB_TLS_CA_FILE);
    return ca;
  });
  assert.equal(opts.permitRedirect, false);
  assert.equal(opts.ssl.ca, ca);
  assert.equal(opts.ssl.rejectUnauthorized, true);
  assert.equal(opts.ssl.minVersion, 'TLSv1.2');
  assert.equal(opts.ssl.servername, 'db.example.test');
  assert.equal(opts.ssl.checkServerIdentity('ignored', { subjectaltname: 'DNS:db.example.test' }), undefined);
  assert.equal(opts.ssl.checkServerIdentity('db.example.test', { subjectaltname: 'DNS:other.example.test' }).code, 'ERR_TLS_CERT_ALTNAME_INVALID');
  const ip = buildDatabaseConnection(local, tlsEnv, () => ca).ssl;
  assert.equal(ip.host, '127.0.0.1');
  assert.equal(ip.servername, undefined);
  assert.equal(ip.checkServerIdentity('ignored', { subjectaltname: 'IP Address:127.0.0.1' }), undefined);
  assert.equal(ip.checkServerIdentity('ignored', { subjectaltname: 'DNS:127.0.0.1' }).code, 'ERR_TLS_CERT_ALTNAME_INVALID');
});

test('erra antes de conectar com CA ausente, ilegível ou parâmetros de transporte conflitantes', () => {
  assert.throws(() => buildDatabaseConnection(remote, {}), { code: 'DB_CA_MISSING' });
  assert.throws(() => buildDatabaseConnection(remote, tlsEnv, () => { throw Error('sensitive path'); }), { code: 'DB_CA_INVALID' });
  assert.throws(() => buildDatabaseConnection(remote, tlsEnv, () => []), { code: 'DB_CA_INVALID' });
  for (const suffix of ['?ssl=true', '?sslaccept=accept_invalid_certs', '?unknown=yes', '?socket=%2Ffake', '?', '#']) {
    assert.throws(() => buildDatabaseConnection(remote + suffix, tlsEnv, () => ca), { code: 'DB_URL_OPTIONS' });
  }
  for (const override of [{ NODE_TLS_REJECT_UNAUTHORIZED: '0' }, { DB_TLS_VERIFY: '0' }, { DATABASE_SSL_MODE: 'preferred' }]) {
    assert.throws(() => buildDatabaseConnection(remote, { ...tlsEnv, ...override }, () => ca), { code: 'DB_TLS_OVERRIDE' });
  }
  assert.throws(() => buildDatabaseConnection(remote, { ...tlsEnv, DEBUG: '*adapter*' }, () => ca), { code: 'DB_DIAGNOSTICS_DENIED' });
});

test('restringe exceção local ao loopback literal fora de produção e bloqueia cliente nativo remoto', () => {
  assert.equal(buildDatabaseConnection(local, localEnv).ssl, false);
  assert.equal(buildDatabaseConnection(local.replace('127.0.0.1', '[::1]'), localEnv).host, '::1');
  for (const hostname of ['localhost', '127.1', '127.0.0.2', '[0:0:0:0:0:0:0:1]', 'db.example.test']) {
    assert.throws(() => buildDatabaseConnection(local.replace('127.0.0.1', hostname), localEnv), { code: 'DB_LOOPBACK_DENIED' });
  }
  assert.throws(() => buildDatabaseConnection(local, { ...localEnv, NODE_ENV: 'production' }), { code: 'DB_LOOPBACK_DENIED' });
  assert.throws(() => buildDatabaseConnection(local, { DB_TRANSPORT: 'loopback' }), { code: 'DB_LOOPBACK_DENIED' });
  assert.throws(() => buildDatabaseConnection(local, { ...localEnv, DB_TLS_CA_FILE: 'unused' }), { code: 'DB_CA_CONFLICT' });
  assert.equal(nativeLoopbackConnection(local, localEnv).host, '127.0.0.1');
  assert.throws(() => nativeLoopbackConnection(remote, tlsEnv), { code: 'DB_NATIVE_BLOCKED' });
  assert.throws(() => nativeLoopbackConnection(remote, localEnv), { code: 'DB_LOOPBACK_DENIED' });
});

test('bloqueia operações conectadas do Prisma CLI e conserva comandos locais de schema', () => {
  for (const args of [['migrate', 'deploy'], ['migrate', 'diff'], ['db', 'pull'], ['studio'], ['generate', '--sql'], ['--config', 'other.js', 'migrate', 'deploy']]) {
    assert.throws(() => assertOfflinePrismaConfig(args), { code: 'DB_MIGRATE_BLOCKED' });
  }
  assert.doesNotThrow(() => assertOfflinePrismaConfig(['validate']));
  assert.doesNotThrow(() => assertOfflinePrismaConfig(['generate']));
});

test('o adaptador mantém o pool injetado quando ele simula falha TLS', async () => {
  const failure = Object.assign(new Error('synthetic certificate error'), { code: 'ER_TLS_IDENTITY_ERROR' });
  let queries = 0;
  let closes = 0;
  const fail = async () => { queries++; throw failure; };
  const pool = {
    query: fail,
    execute: fail,
    getConnection: fail,
    async end() { closes++; },
  };
  // The adapter identifies an existing pool by getConnection and does not construct a driver pool.
  const adapter = await new PrismaMariaDb(pool, { disposeExternalPool: true }).connect();
  try {
    await assert.rejects(adapter.queryRaw({ sql: 'SELECT 1', args: [], argTypes: [] }));
  } finally {
    await adapter.dispose();
  }
  assert.equal(queries, 2);
  assert.equal(closes, 1);
});

test('sanitiza URL malformada, causa, erro do driver e material PEM nos diagnósticos', () => {
  const output = [];
  const write = (...fields) => output.push(fields.join(' '));
  const sensitive = 'mysql://sample-secret@[bad-host-----BEGIN CERTIFICATE-----';
  assert.throws(() => buildDatabaseConnection(sensitive, {}), (error) => {
    reportDatabaseFailure('start', error, write);
    return error.code === 'DB_URL_INVALID' && !error.cause && !error.input;
  });
  const error = Object.assign(new Error(sensitive), { code: sensitive, cause: sensitive });
  reportDatabaseFailure('check', error, write);
  assert.match(output[0], /DATABASE_URL inválida/);
  assert.match(output[1], /Falha na operação/);
  assert.doesNotMatch(output.join(' '), /sample-secret|CERTIFICATE|mysql:\/\//);
});

function dispatch(app, path) {
  return new Promise((resolve, reject) => {
    const socket = new Duplex({ read() {}, write(_chunk, _encoding, done) { done(); } });
    const req = new IncomingMessage(socket);
    req.url = path;
    req.method = 'GET';
    req.headers = {};
    req.push(null);
    const res = new ServerResponse(req);
    res.assignSocket(socket);
    res.once('finish', () => {
      socket.destroy();
      resolve({ status: res.statusCode, cache: res.getHeader('cache-control') });
    });
    app(req, res, reject);
  });
}

test('liveness, readiness e rotas de dados durante falha TLS, recuperação e nova indisponibilidade', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const modes = [];
  const transport = buildDatabaseConnection(remote, tlsEnv, () => ca);
  const prisma = { $queryRaw: async () => {
    modes.push(transport.ssl);
    if (fault) throw new Error('synthetic TLS handshake failure');
    return [{ Variable_name: 'Ssl_cipher', Value: cipher }];
  } };
  let fault = true;
  let cipher = 'TLS_FAKE';
  let starts = 0;
  let reconciliations = 0;
  let mayWork;
  const runtime = createDatabaseRuntime({
    probe: () => probeDatabase(prisma, true),
    outbox: {
      start: async (_interval, check) => { starts++; mayWork = check; },
      stop() {},
    },
    reconcile: async () => { reconciliations++; },
    report() {},
  });
  t.after(() => runtime.stop());
  const app = createApp({ prisma, config: { mailEnabled: false }, databaseReady: runtime.check });
  assert.equal((await dispatch(app, '/api/v1/health')).status, 200);
  assert.equal(modes.length, 0);
  await runtime.start();
  assert.deepEqual(modes, [transport.ssl]);
  assert.equal(starts, 0);
  assert.deepEqual(await dispatch(app, '/api/v1/health/ready'), { status: 503, cache: 'no-store' });
  assert.deepEqual(await dispatch(app, '/api/v1/images/fake/content'), { status: 503, cache: 'private, no-store' });
  fault = false;
  cipher = '';
  assert.equal((await dispatch(app, '/api/v1/health/ready')).status, 503);
  cipher = 'TLS_FAKE';
  t.mock.timers.tick(5_000);
  await runtime.check();
  await Promise.resolve();
  assert.equal(starts, 1);
  assert.equal((await dispatch(app, '/api/v1/health/ready')).status, 200);
  fault = true;
  assert.equal(await mayWork(), false);
  t.mock.timers.tick(60_000);
  await runtime.check();
  assert.equal(reconciliations, 0);
  assert.equal((await dispatch(app, '/api/v1/users')).status, 503);
  fault = false;
  assert.equal(await mayWork(), true);
  t.mock.timers.tick(60_000);
  await runtime.check();
  await Promise.resolve();
  assert.equal(reconciliations, 1);
  assert.equal(starts, 1);
  assert.ok(modes.every((ssl) => ssl === transport.ssl));
});

test('checagens concorrentes dividem a sonda em andamento', async () => {
  let finish;
  const pending = new Promise((resolve) => { finish = resolve; });
  let probes = 0;
  const runtime = createDatabaseRuntime({
    probe: () => { probes++; return pending; },
    outbox: { stop() {} },
  });
  const first = runtime.check();
  assert.equal(runtime.check(), first);
  finish();
  assert.equal(await first, true);
  assert.equal(probes, 1);
  await runtime.stop();
  assert.equal(await runtime.check(), false);
});
