import { randomUUID } from 'node:crypto';
import { AppError } from '../../shared/errors/app-error.js';
import { runCriticalTransaction } from '../../infrastructure/database/transaction.js';

const notFound = () => new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Anexo não encontrado.');
const conflict = (code, message) => new AppError(409, code, message);
const globalRole = (actor) => ['ADMIN_MASTER', 'SECRETARY'].includes(actor.roleCode);
const visible = async (db, actor, task) => {
  if (task.deletedAt || !task.currentCycleId) return false;
  if (globalRole(actor)) return true;
  if (actor.roleCode === 'MANAGER') {
    return Boolean(await db.teamManager.findFirst({ where: { teamId: task.teamId, userId: actor.userId, endedAt: null } }));
  }
  return Boolean(await db.taskAssignment.findFirst({ where: { cycleId: task.currentCycleId, userId: actor.userId, endedAt: null } }));
};

export const createAttachmentService = ({ prisma, taskFiles }) => {
  async function claim(tx, actorId, taskId, cycleId, ids, origin) {
    if (!ids?.length) return [];
    const stagedIds = [...new Set(ids)];
    if (stagedIds.length !== ids.length) throw conflict('STAGED_UPLOAD_CONFLICT', 'O mesmo anexo foi informado mais de uma vez.');
    const where = { id: { in: stagedIds }, uploadedById: actorId, status: 'STAGED', expiresAt: { gt: new Date() } };
    const rows = await tx.stagedUpload.findMany({ where });
    if (rows.length !== stagedIds.length) throw conflict('STAGED_UPLOAD_UNAVAILABLE', 'Um ou mais anexos não estão disponíveis para associação.');
    await taskFiles.publish(tx, { taskId, uploadedById: actorId, files: rows.map((row) => ({ ...row, storageKey: row.stagingKey })) });
    const claimed = await tx.stagedUpload.updateMany({ where, data: { status: 'CLAIMED', claimedAt: new Date() } });
    if (claimed.count !== rows.length) throw conflict('STAGED_UPLOAD_CONFLICT', 'Um anexo foi reivindicado por outra operação.');
    return Promise.all(rows.map((row) => tx.taskAttachment.create({ data: {
      id: randomUUID(), cycleId, uploadedById: actorId, origin,
      originalName: row.originalName, storageKey: row.stagingKey, mimeType: row.mimeType,
      sizeBytes: row.sizeBytes, checksum: row.checksum,
    } })));
  }

  const findVisible = async (db, actor, id) => {
    const attachment = await db.taskAttachment.findUnique({ where: { id }, include: { cycle: { include: { task: true } } } });
    if (!attachment || attachment.deletedAt || !(await visible(db, actor, attachment.cycle.task))) throw notFound();
    return attachment;
  };

  return {
    claimInitial: (tx, actorId, cycleId, ids, taskId) => claim(tx, actorId, taskId, cycleId, ids, 'INITIAL'),
    claimExecution: (tx, actorId, cycleId, ids, taskId) => claim(tx, actorId, taskId, cycleId, ids, 'EXECUTION'),
    async verifyInitialReplay(actorId, taskId, ids) {
      const staged = await prisma.stagedUpload.findMany({ where: {
        id: { in: ids }, uploadedById: actorId, status: 'CLAIMED',
      } });
      const attachments = await prisma.taskAttachment.findMany({ where: {
        cycle: { taskId }, uploadedById: actorId, origin: 'INITIAL', deletedAt: null,
        storageKey: { in: staged.map(({ stagingKey }) => stagingKey) },
      } });
      if (attachments.length !== ids.length) throw notFound();
      for (const attachment of attachments) {
        const handle = await taskFiles.openPublished(attachment);
        await handle.close();
      }
    },
    async list(actor, taskId) {
      const task = await prisma.task.findFirst({ where: { id: taskId, deletedAt: null } });
      if (!task || !(await visible(prisma, actor, task))) throw notFound();
      const attachments = await prisma.taskAttachment.findMany({
        where: { cycle: { taskId }, deletedAt: null },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true, origin: true, originalName: true, mimeType: true, sizeBytes: true, checksum: true,
          createdAt: true, storageKey: true, uploadedBy: { select: { id: true, name: true } },
          cycle: { select: { cycleNumber: true } },
        },
      });
      const approved = await taskFiles.approvedKeys(attachments);
      return attachments.map(({ storageKey, sizeBytes, ...item }) => ({
        ...item, sizeBytes: Number(sizeBytes), cycleNumber: item.cycle.cycleNumber,
        canRemove: item.uploadedBy.id === actor.userId || globalRole(actor),
        verificationStatus: approved.has(storageKey) ? 'VERIFIED' : 'PENDING',
      }));
    },
    async content(actor, id) {
      const attachment = await findVisible(prisma, actor, id);
      const handle = await taskFiles.openPublished(attachment);
      return { attachment, stream: handle.createReadStream({ start: 0 }) };
    },
    async remove(request, id) {
      return runCriticalTransaction(prisma, async (tx) => {
        const attachment = await findVisible(tx, request.auth, id);
        if (attachment.uploadedById !== request.auth.userId && !globalRole(request.auth)) {
          throw new AppError(403, 'ATTACHMENT_DELETE_FORBIDDEN', 'Sem permissão para remover este anexo.');
        }
        if (tx.taskDeliberationAttachment && tx.taskDiligenceAttachment) {
          const extensions = await tx.$queryRaw`SELECT TABLE_NAME AS name FROM information_schema.TABLES
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('task_deliberation_attachments','task_diligence_attachments')`;
          const names = new Set(extensions.map(({ name }) => name));
          const lookup = { where: { attachmentId: id }, select: { attachmentId: true } };
          if ((names.has('task_deliberation_attachments') && await tx.taskDeliberationAttachment.findUnique(lookup)) ||
            (names.has('task_diligence_attachments') && await tx.taskDiligenceAttachment.findUnique(lookup))) {
            throw conflict('ATTACHMENT_OFFICIAL_RECORD', 'O anexo faz parte de um registro de deliberação ou diligência.');
          }
        }
        const deletedAt = new Date();
        const result = await tx.taskAttachment.updateMany({ where: { id, deletedAt: null }, data: { deletedAt } });
        if (!result.count) throw notFound();
        await tx.auditEvent.create({ data: {
          id: randomUUID(), actorId: request.auth.userId, entityType: 'TaskAttachment', entityId: id,
          action: 'TASK_ATTACHMENT_DELETED', reason: request.body?.reason ?? null, correlationId: request.correlationId,
        } });
        return { id, deletedAt };
      });
    },
  };
};
