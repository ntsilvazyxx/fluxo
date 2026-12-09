import { setTimeout as wait } from 'node:timers/promises';
import { createOutboxService } from './outbox.service.js';
import { createReminderScheduler } from './outbox.scheduler.js';

export const createOutboxWorker = ({ prisma, emailSender, config, reminderScheduler = createReminderScheduler({ prisma }) }) => {
  const service = createOutboxService({ emailSender, config });
  let running = false;
  let sleep;

  const processOne = async () => {
    const event = await service.claimEvent(prisma);
    if (!event) return false;

    try {
      await service.processEvent(prisma, event);
      await service.completeEvent(prisma, event.id, true);
      return true;
    } catch {
      const message = event.eventType === 'PASSWORD_RESET_REQUESTED'
        ? 'Falha na entrega de recuperação.'
        : 'Falha no processamento do evento.';
      await service.completeEvent(prisma, event.id, false, message);
      return true;
    }
  };

  const recover = async () => {
    const result = await service.recoverOrphaned(prisma);
    if (result.count > 0) {
      console.info(`[OUTBOX] ${result.count} eventos órfãos recuperados.`);
    }
  };

  const runOnce = async ({ scheduleReminders = true, canWork = async () => true } = {}) => {
    if (!await canWork()) return;
    await recover();
    if (scheduleReminders && await canWork()) await reminderScheduler.scheduleDeadlineReminders();
    if (scheduleReminders && await canWork() && reminderScheduler.scheduleDiligenceReminders) {
      await reminderScheduler.scheduleDiligenceReminders();
    }
    while (await canWork() && await processOne()) { /* Continue draining eligible events. */ }
  };

  const start = async (intervalMs = 60_000, isDatabaseReady = async () => true) => {
    if (running) return;
    running = true;
    console.info('[OUTBOX] Worker iniciado.');
    while (running) {
      try {
        await runOnce({ canWork: async () => running && await isDatabaseReady() && running });
      } catch {
        console.error(JSON.stringify({ event: 'outbox_loop_error' }));
      }
      if (running) {
        sleep = new AbortController();
        try { await wait(intervalMs, undefined, { signal: sleep.signal, ref: false }); }
        catch (error) { if (error.name !== 'AbortError') throw error; }
      }
    }
    console.info('[OUTBOX] Worker parado.');
  };

  const stop = () => {
    running = false;
    sleep?.abort();
  };

  return { start, stop, runOnce };
};
