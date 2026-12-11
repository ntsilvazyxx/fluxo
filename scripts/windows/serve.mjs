import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { createServer as createControlServer } from 'node:net';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import helmet from 'helmet';
import { startBackend } from '../../backend/src/server.js';

const clientPath = fileURLToPath(new URL('../../../client/', import.meta.url));
const index = resolve(clientPath, 'index.html');
const pipe = process.env.FLUXO_RELEASE_PIPE;
const ready = process.env.FLUXO_RELEASE_READY;
const local = process.argv[2] === '--local';

function reportStartupError(message) {
  console.error(message);
  throw new Error(message);
}

function listen(app, env, onListening) {
  const cert = process.env.RELEASE_TLS_CERT;
  const key = process.env.RELEASE_TLS_KEY;
  const host = local || env.hml ? '127.0.0.1' : process.env.RELEASE_WEB_HOST || '127.0.0.1';
  if (Boolean(cert) !== Boolean(key) || (!cert && (env.nodeEnv === 'production' || host !== '127.0.0.1'))) {
    reportStartupError('Configure RELEASE_TLS_CERT e RELEASE_TLS_KEY para publicar com HTTPS.');
  }
  if (!existsSync(index)) reportStartupError('Arquivo client/index.html ausente na release.');

  const web = express();
  web.disable('x-powered-by');
  web.use(helmet({
    contentSecurityPolicy: {
      directives: {
        'img-src': ["'self'", 'blob:', 'data:'],
        'frame-ancestors': ["'none'"],
        'upgrade-insecure-requests': cert ? [] : null,
      },
    },
    xFrameOptions: { action: 'deny' },
    strictTransportSecurity: cert ? undefined : false,
  }));
  web.use('/assets', express.static(resolve(clientPath, 'assets'), {
    immutable: true, maxAge: '1y', index: false, redirect: false,
  }));
  web.use('/assets', (_request, response) => response.sendStatus(404));
  web.use(express.static(clientPath, {
    index: false, redirect: false, cacheControl: false,
    setHeaders: (response, path) => {
      if (path === index) response.setHeader('Cache-Control', 'no-cache');
    },
  }));
  web.get('/{*path}', (request, response) => {
    if (request.path !== '/index.html' && extname(request.path)) return response.sendStatus(404);
    return response.set('Cache-Control', 'no-cache').sendFile(index);
  });

  const handle = (request, response) => (
    /^\/api(?:\/|\?|$)/i.test(request.url) ? app : web
  )(request, response);
  let server;
  try {
    server = cert
      ? createHttpsServer({ cert: readFileSync(cert), key: readFileSync(key), minVersion: 'TLSv1.2' }, handle)
      : createHttpServer(handle);
  } catch {
    reportStartupError('Nao foi possivel carregar o certificado e a chave HTTPS da release.');
  }

  const control = createControlServer((socket) => {
    socket.setTimeout(1000, () => socket.destroy());
    socket.once('data', () => {
      socket.end();
      process.emit('SIGTERM');
    });
  });
  server.once('close', () => control.close());
  control.once('error', () => {
    console.error('Falha ao abrir o controle de parada da release.');
    process.exitCode = 1;
    process.emit('SIGTERM');
  });
  return server.listen({ host, port: env.port }, () => {
    control.listen(`\\\\.\\pipe\\${pipe}`, () => {
      const address = host === '0.0.0.0' || host === '::' ? 'localhost' : host;
      const hostname = address.includes(':') ? `[${address}]` : address;
      const url = env.nodeEnv === 'production'
        ? env.appBaseUrl
        : `${cert ? 'https' : 'http'}://${hostname}:${env.port}`;
      writeFileSync(`${ready}.tmp`, url);
      renameSync(`${ready}.tmp`, ready);
      console.info(`Fluxo escutando em ${url}`);
      onListening();
    });
  });
}

if (!pipe || !ready) throw new Error('Inicie a aplicacao com start.bat.');
// This listener terminates HTTP(S) itself; direct clients cannot set proxy identity headers.
process.env.TRUST_PROXY = '0';
if (local) {
  dotenv.config({ path: new URL('../../.env', import.meta.url), quiet: true });
  const origin = `http://127.0.0.1:${Number(process.env.PORT ?? 3001)}`;
  Object.assign(process.env, {
    NODE_ENV: 'development',
    DB_TRANSPORT: 'loopback',
    APP_BASE_URL: origin,
    CORS_ORIGINS: origin,
    COOKIE_SECURE: '0',
  });
  // Cache the backend configuration before removing values loaded from .env.
  await import('../../backend/src/config/env.js');
  for (const name of ['DB_TLS_CA_FILE', 'RELEASE_TLS_CERT', 'RELEASE_TLS_KEY']) {
    delete process.env[name];
  }
}
await startBackend({ listen });
