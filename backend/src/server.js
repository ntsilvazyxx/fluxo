import { pathToFileURL } from 'node:url';
import { validateHmlApplication } from './config/hml.js';
import { validateHmlSchema } from './infrastructure/database/hml-schema-versioned.js';
import { runDatabaseCommand } from './infrastructure/database/connection-policy.js';
import { createPrismaClient } from './infrastructure/database/prisma.js';
import { createDatabaseRuntime, probeDatabase } from './infrastructure/database/readiness.js';

export function startBackend(options) {
  return runDatabaseCommand('[SEAF] Inicialização', () => initialize(options));
}

async function initialize({ listen = listenForApi } = {}) {
  const [{ createApp }, { env }] = await Promise.all([import('./app.js'), import('./config/env.js')]);
  try { validateHmlApplication(); }
  catch (error) { console.error(error.message); process.exitCode = 1; return; }
  const prisma = createPrismaClient();
  if (env.hml) {
    if (process.env.HML_DISCARDABLE_REF === '1') {
      const [identity] = await prisma.$queryRaw`SELECT DATABASE() db, CURRENT_USER() account,
        @@port port, @@server_id instanceId, @@bind_address bindAddress`;
      if (identity?.db !== 'seaf_hml_ref_block02' || Number(identity.port) !== 3307 ||
          Number(identity.instanceId) !== 330700 || identity.bindAddress !== '127.0.0.1') {
        await prisma.$disconnect();
        console.error('HML bloqueada: runtime descartável fora do scope autorizado.');
        process.exitCode = 1;
        return;
      }
    } else {
    try { await validateHmlSchema(prisma, 'application'); }
    catch {
      await prisma.$disconnect();
      console.error('HML bloqueada: conexão, isolamento da conta ou estrutura não confirmados.');
      process.exitCode = 1;
      return;
    }
    }
  }
  const requireTls = process.env.DB_TRANSPORT !== 'loopback';
  const app = createApp({ prisma, databaseReady: () => database.check(), prepareOutboxWorker: true });
  const database = createDatabaseRuntime({
    probe: () => probeDatabase(prisma, requireTls),
    outbox: app.locals.outboxWorker,
    reconcile: app.locals.reconcileAttachments,
  });
  if ([env.attachmentStorageDriver, env.chatAttachmentStorageDriver, env.imageStorageDriver].includes('database')) {
    console.info(JSON.stringify({
      event: 'attachment_storage_configuration',
      attachments: env.attachmentStorageDriver,
      chat: env.chatAttachmentStorageDriver,
      images: env.imageStorageDriver,
    }));
  }
  const server = listen(app, env, () => {
    void database.start();
  });
  let stopping;
  const shutdown = () => {
    stopping ??= runDatabaseCommand('[SEAF] Encerramento', async () => {
      const drained = database.stop();
      await new Promise((resolve) => server.close(resolve));
      await drained;
      await prisma.$disconnect();
    });
  };

  server.once('error', () => {
    console.error('[SEAF] Falha no servidor HTTP.');
    process.exitCode = 1;
    shutdown();
  });
  if (env.hml && process.connected) process.once('disconnect', shutdown);
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

function listenForApi(app, env, onListening) {
  return app.listen({ port: env.port, ...(env.hml && { host: '127.0.0.1' }) }, () => {
    console.info(`SEAF API escutando em http://localhost:${env.port}/api/v1`);
    onListening();
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await startBackend();
}
