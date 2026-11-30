import { runDatabaseCommand } from './infrastructure/database/connection-policy.js';
import { createPrismaClient } from './infrastructure/database/prisma.js';
import { createDatabaseRuntime, probeDatabase } from './infrastructure/database/readiness.js';

await runDatabaseCommand('[SEAF] Inicialização', async () => {
  const [{ createApp }, { env }] = await Promise.all([import('./app.js'), import('./config/env.js')]);
  const prisma = createPrismaClient();
  const requireTls = process.env.DB_TRANSPORT !== 'loopback';
  const app = createApp({ prisma, databaseReady: () => database.check(), prepareOutboxWorker: true });
  const database = createDatabaseRuntime({
    probe: () => probeDatabase(prisma, requireTls),
    outbox: app.locals.outboxWorker,
    reconcile: () => app.locals.taskFiles.reconcile(),
  });
  const server = app.listen(env.port, () => {
    console.info(`SEAF API escutando em http://localhost:${env.port}/api/v1`);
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
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
});
