export async function administrativeIndicators(prisma, tasks) {
  const byCycle = new Map();
  if (!tasks.length || !prisma.taskDeliberation || !prisma.taskDiligence) return byCycle;
  const tables = await prisma.$queryRaw`SELECT TABLE_NAME name FROM information_schema.TABLES
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('task_deliberations','task_diligences')`;
  const names = new Set(tables.map(({ name }) => name));
  const cycleIds = tasks.flatMap(({ currentCycleId }) => currentCycleId ? [currentCycleId] : []);
  if (!cycleIds.length) return byCycle;

  const [deliberations, diligences] = await Promise.all([
    names.has('task_deliberations') ? prisma.taskDeliberation.findMany({
      where: { cycleId: { in: cycleIds }, status: 'PENDING' }, select: { cycleId: true },
    }) : [],
    names.has('task_diligences') ? prisma.taskDiligence.findMany({
      where: { cycleId: { in: cycleIds }, status: { in: ['SENT','WAITING_RESPONSE','RESPONSE_RECORDED'] } },
      select: { cycleId: true, status: true, ordinal: true, dueAt: true, suspendFrom: true, suspendUntil: true,
        ruleVersion: { select: { timeoutPolicy: true, _count: { select: { steps: true } } } } },
    }) : [],
  ]);
  for (const { cycleId } of deliberations) byCycle.set(cycleId, { deliberationPending: true });
  const now = new Date();
  for (const record of diligences) {
    const overdue = Boolean(record.dueAt && record.dueAt < now && record.status !== 'RESPONSE_RECORDED');
    const resumesAtDeadline = record.ruleVersion.timeoutPolicy === 'RESUME_AT_DEADLINE' ||
      record.ordinal === record.ruleVersion._count.steps;
    byCycle.set(record.cycleId, {
      ...byCycle.get(record.cycleId),
      diligence: {
        ordinal: record.ordinal, max: record.ruleVersion._count.steps, overdue,
        pendingClose: overdue || record.status === 'RESPONSE_RECORDED',
        suspended: Boolean(record.suspendFrom && !record.suspendUntil && !(overdue && resumesAtDeadline)),
        dueAt: record.dueAt,
      },
    });
  }
  return byCycle;
}
