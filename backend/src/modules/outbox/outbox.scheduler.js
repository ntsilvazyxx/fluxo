import { randomUUID } from 'node:crypto';

export const createReminderScheduler = ({ prisma }) => {

  const scheduleDiligenceReminders = async () => {
    if (!prisma.taskDiligence) return [];
    const [table] = await prisma.$queryRaw`SELECT TABLE_NAME name FROM information_schema.TABLES
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='task_diligences'`;
    if (!table) return [];
    const now = new Date();
    const items = await prisma.taskDiligence.findMany({
      where: {
        status: { in: ['SENT', 'WAITING_RESPONSE', 'RESPONSE_RECORDED'] },
        task: { deletedAt: null },
        cycle: { closedAt: null },
      },
      select: {
        id: true, taskId: true, cycleId: true, ordinal: true, dueAt: true, status: true,
        ruleVersion: { select: { timeoutPolicy: true, steps: { select: { id: true } } } },
        ...(prisma.diligenceRuleSet ? {
          diligenceRuleSet: { select: { timeoutPolicy: true, maxDiligences: true, steps: { select: { id: true } } } },
        } : {}),
      },
    });
    const created = [];
    for (const item of items) {
      if (!item.dueAt || item.dueAt >= now) continue;
      const totalSteps = item.diligenceRuleSet?.maxDiligences ?? item.ruleVersion?.steps?.length ?? 3;
      const last = item.ordinal === totalSteps;
      const eventType = last ? 'DILIGENCE_LAST_OVERDUE' : 'DILIGENCE_INTERMEDIATE_OVERDUE';
      const dedupeKey = `diligence-reminder:${item.id}:${eventType}:${item.status}:${item.dueAt.toISOString().slice(0, 13)}`;
      if (await prisma.outboxEvent.findUnique({ where: { dedupeKey } })) continue;
      try {
        await prisma.outboxEvent.create({
          data: {
            id: randomUUID(), eventType,
            payloadJson: { taskId: item.taskId, cycleId: item.cycleId, diligenceId: item.id,
              ordinal: item.ordinal, dueAt: item.dueAt, last },
            dedupeKey,
          },
        });
      } catch (error) {
        if (error.code !== 'P2002' || !await prisma.outboxEvent.findUnique({ where: { dedupeKey } })) throw error;
        continue;
      }
      created.push({ diligenceId: item.id, eventType });
    }
    return created;
  };

  const scheduleDeadlineReminders = async ({ taskIds } = {}) => {
    const now = new Date();
    const soonThreshold = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const cycles = await prisma.taskCycle.findMany({
      where: {
        ...(taskIds ? { taskId: { in: taskIds } } : {}),
        task: { deletedAt: null },
        closedAt: null,
        status: { in: ['PENDING', 'AWAITING_ACCEPTANCE', 'IN_PROGRESS'] },
        deadlineAt: { not: null, lte: soonThreshold },
      },
      include: {
        assignments: { where: { endedAt: null }, select: { userId: true } },
        deadlineChanges: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });

    const created = [];

    for (const cycle of cycles) {
      if (!cycle.deadlineAt) continue;

      const effectiveDeadline = cycle.deadlineChanges?.[0]?.newDeadlineAt ?? cycle.deadlineAt;
      const isOverdue = new Date(effectiveDeadline) < now;
      const isSoon = !isOverdue && new Date(effectiveDeadline) <= soonThreshold;

      if (!isOverdue && !isSoon) continue;

      const eventType = isOverdue ? 'TASK_OVERDUE' : 'TASK_DEADLINE_SOON';
      const dedupeKey = `reminder:${cycle.taskId}:${eventType}:${cycle.version}:${Math.floor(new Date(effectiveDeadline).getTime() / (60 * 60 * 1000))}`;

      const existing = await prisma.outboxEvent.findUnique({ where: { dedupeKey } });
      if (existing) continue;

      await prisma.outboxEvent.create({
        data: {
          id: randomUUID(),
          eventType,
          payloadJson: {
            taskId: cycle.taskId,
            cycleId: cycle.id,
            deadlineAt: effectiveDeadline,
            cycleNumber: cycle.cycleNumber,
          },
          dedupeKey,
        },
      });
      created.push({ cycleId: cycle.id, eventType });
    }

    return created;
  };

  return { scheduleDeadlineReminders, scheduleDiligenceReminders };
};
