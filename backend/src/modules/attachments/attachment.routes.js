import { Router } from 'express';
import { canAdminCreateTask } from '../../config/features.js';
import { pipeline } from 'node:stream/promises';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { authenticate } from '../../middlewares/authenticate.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../shared/http/async-handler.js';
import { AppError } from '../../shared/errors/app-error.js';
import { runCriticalTransaction } from '../../infrastructure/database/transaction.js';
import { createAttachmentService } from './attachment.service.js';
import { inspectAttachment } from './attachment.validation.js';
import { lockTaskPointer } from '../tasks/task.service.js';

const fileIdSchema = z.object({ params: z.object({ id: z.string().uuid() }) });
const claimExecutionSchema = z.object({
  body: z.object({ stagedIds: z.array(z.string().uuid()).max(1000).default([]), expectedVersion: z.number().int().nonnegative() }),
  params: z.object({ id: z.string().uuid() }),
});
export const createAttachmentRouter = ({ prisma, config, taskFiles, receiveTaskFile }) => {
  const router = Router();
  const service = createAttachmentService({ prisma, taskFiles });
  router.use(authenticate({ prisma, config }));
  router.get('/config', (_req, res) => res.json({ data: { maxBytes: config.attachmentTechnicalMaxBytes } }));
  router.post('/staged', (req, _res, next) => {
    if (!['SECRETARY', 'MANAGER', 'TECHNICIAN'].includes(req.auth.roleCode) &&
        !(req.auth.roleCode === 'ADMIN_MASTER' && canAdminCreateTask(config, req.auth.userId))) {
      return next(new AppError(403, 'ATTACHMENT_UPLOAD_FORBIDDEN', 'Sem permissão para enviar anexos.'));
    }
    next();
  }, receiveTaskFile({
    field: 'attachment', maxBytes: config.attachmentTechnicalMaxBytes,
    fields: 0, inspector: inspectAttachment, stageAttachment: true,
  }, (_req, res, upload) => {
    res.status(201).json({ data: { id: upload.id, originalName: upload.originalName, mimeType: upload.mimeType, sizeBytes: Number(upload.sizeBytes), expiresAt: upload.expiresAt } });
  }), (error, _req, _res, next) => {
    if (error instanceof AppError && error.code === 'TASK_FILE_SCAN_UNAVAILABLE') {
      return next(new AppError(503, 'ATTACHMENT_SCANNER_UNAVAILABLE', 'Scanner de segurança indisponível.'));
    }
    next(error);
  });
  router.delete('/staged/:id', validate(fileIdSchema), asyncHandler(async (req, res) => {
    if (!await taskFiles.discard(req.validated.params.id, { owner: req.auth.userId })) {
      throw new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Anexo não encontrado.');
    }
    res.status(204).end();
  }));
  router.post('/tasks/:id/attachments', validate(claimExecutionSchema), asyncHandler(async (req, res) => {
    const { id: taskId } = req.validated.params;
    const { stagedIds, expectedVersion } = req.validated.body;
    const claims = await runCriticalTransaction(prisma, async (tx) => {
      const { task, parentCycle } = await lockTaskPointer(tx, taskId);
      if (task.parentCycleId && (!parentCycle || parentCycle.closedAt)) {
        throw new AppError(409, 'PARENT_CYCLE_CLOSED', 'O ciclo principal da subtarefa está indisponível.');
      }
      const roleCode = req.auth.roleCode;
      if (roleCode !== 'ADMIN_MASTER' && roleCode !== 'SECRETARY') {
        if (roleCode === 'MANAGER') {
          const isManager = Boolean(await tx.teamManager.findFirst({ where: { teamId: task.teamId, userId: req.auth.userId, endedAt: null } }));
          if (!isManager) throw new AppError(403, 'ATTACHMENT_UPLOAD_FORBIDDEN', 'Sem permissão para enviar anexos a esta tarefa.');
        } else {
          const isAssigned = Boolean(await tx.taskAssignment.findFirst({ where: { cycleId: task.currentCycleId, userId: req.auth.userId, endedAt: null } }));
          if (!isAssigned) throw new AppError(403, 'ATTACHMENT_UPLOAD_FORBIDDEN', 'Sem permissão para enviar anexos a esta tarefa.');
        }
      }
      const cycle = await tx.taskCycle.findUnique({ where: { id: task.currentCycleId } });
      if (!cycle || cycle.closedAt) throw new AppError(409, 'TASK_CYCLE_CLOSED', 'O ciclo atual já foi encerrado.');
      if (cycle.version !== expectedVersion) throw new AppError(409, 'TASK_VERSION_CONFLICT', 'A tarefa foi alterada por outra pessoa.');
      if (cycle.status !== 'IN_PROGRESS') throw new AppError(422, 'ATTACHMENT_EXECUTION_REQUIRES_IN_PROGRESS', 'Anexos de execução exigem ciclo em andamento.');
      const claimed = await service.claimExecution(tx, req.auth.userId, cycle.id, stagedIds, task.id);
      await tx.auditEvent.create({ data: { id: randomUUID(), actorId: req.auth.userId, entityType: 'TaskAttachment', entityId: cycle.id, action: 'TASK_ATTACHMENT_EXECUTION_UPLOADED', afterJson: { taskId, cycleId: cycle.id, attachmentCount: claimed.length, origin: 'EXECUTION' }, correlationId: req.correlationId } });
      return claimed;
    });
    res.status(201).json({ data: { attachments: claims.map((file) => ({ id: file.id, originalName: file.originalName, mimeType: file.mimeType, sizeBytes: Number(file.sizeBytes), origin: file.origin })) } });
  }));
  router.get('/tasks/:id', asyncHandler(async (req, res) => res.json({ data: { attachments: await service.list(req.auth, req.params.id) } })));
  router.get('/:id/content', validate(fileIdSchema), asyncHandler(async (req, res) => {
    const { attachment, stream } = await service.content(req.auth, req.validated.params.id);
    res.type(attachment.mimeType);
    res.setHeader('content-disposition', `attachment; filename="${encodeURIComponent(attachment.originalName)}"`);
    res.set({ 'Content-Length': String(attachment.sizeBytes), 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    await pipeline(stream, res);
  }));
  router.delete('/:id', validate(fileIdSchema), asyncHandler(async (req, res) => res.json({ data: await service.remove(req, req.validated.params.id) })));
  return router;
};
