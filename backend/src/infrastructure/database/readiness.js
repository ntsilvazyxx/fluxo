export function createDatabaseRuntime({ probe, outbox, reconcile, report = console.error }) {
  let stopped = false;
  let pending;
  let available;
  let worker;
  let reconciliation;
  let monitor;
  let cleanup;

  function check() {
    if (stopped) return Promise.resolve(false);
    pending ??= Promise.resolve().then(probe).then(
      () => {
        if (stopped) return false;
        available = true;
        return true;
      },
      () => {
        if (available !== false && !stopped) report('Banco indisponível para o SEAF.');
        available = false;
        return false;
      },
    ).finally(() => { pending = undefined; });
    return pending;
  }

  async function startWorkerIfReady() {
    if (await check() && !stopped) {
      worker ??= outbox.start(60_000, check).catch(() => report('Falha no worker de outbox.'));
    }
  }

  function start() {
    if (monitor || stopped) return;
    monitor = setInterval(() => void startWorkerIfReady(), 5_000);
    cleanup = setInterval(() => {
      if (reconciliation || stopped) return;
      reconciliation = check().then((ready) => {
        if (ready && !stopped) return reconcile();
      }).catch(() => report('Falha na reconciliação dos anexos.'))
        .finally(() => { reconciliation = undefined; });
    }, 60_000);
    monitor.unref();
    cleanup.unref();
    return startWorkerIfReady();
  }

  async function stop() {
    stopped = true;
    clearInterval(monitor);
    clearInterval(cleanup);
    outbox.stop();
    await Promise.allSettled([pending, worker, reconciliation]);
  }

  return { check, start, stop };
}

export async function probeDatabase(prisma, requireTls) {
  if (requireTls) {
    const [row] = await prisma.$queryRaw`SHOW SESSION STATUS LIKE 'Ssl_cipher'`;
    if (typeof row?.Value !== 'string' || !row.Value) throw new Error('Banco sem cifra TLS.');
  } else {
    await prisma.$queryRaw`SELECT 1`;
  }
}
