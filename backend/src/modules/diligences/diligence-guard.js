import { accessConflict, openStatuses } from './diligence.policy.js';

export async function requireSettledDiligences(tx, taskIds) {
  if (!tx.taskDiligence || !taskIds.length) return;
  const rows = await tx.$queryRaw`SELECT TABLE_NAME FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'task_diligences'`;
  if (!rows.length) return;
  const open = await tx.taskDiligence.findFirst({
    where: { taskId: { in: taskIds }, status: { in: openStatuses } },
    select: { id: true },
  });
  if (open) throw accessConflict('Encerre ou cancele a diligência antes de fechar a tarefa.');
}
