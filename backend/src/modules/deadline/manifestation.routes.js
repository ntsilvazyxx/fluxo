import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/authenticate.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../shared/http/async-handler.js';
import { AppError } from '../../shared/errors/app-error.js';
import { executeIdempotent, requireIdempotencyKey } from '../../shared/http/idempotency.js';
import { lockTaskPointer, scopeWhere } from '../tasks/task.service.js';
import { requireExpectedVersion } from '../tasks/task.policy.js';

const uuid = z.string().uuid();
const params = z.object({ taskId: uuid });
const bodySchema = z.object({
  expectedVersion: z.number().int().nonnegative(),
  reference: z.string().trim().min(3).max(255),
  description: z.string().trim().min(5).max(4000),
  occurredAt: z.iso.datetime(),
});

async function available(db) {
  const [table] = await db.$queryRaw`SELECT TABLE_NAME name FROM information_schema.TABLES
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='task_administrative_manifestations'`;
  return Boolean(table);
}

export function createAdministrativeManifestationRouter({ prisma, config }) {
  const router = Router();
  const auth = authenticate({ prisma, config });
  router.get('/:taskId/administrative-manifestations', auth, validate(z.object({ params })), asyncHandler(async (req, res) => {
    const task = await prisma.task.findFirst({
      where: { id: req.validated.params.taskId, deletedAt: null, ...scopeWhere(req.auth) },
      select: { id: true },
    });
    if (!task) throw new AppError(404, 'TASK_NOT_FOUND', 'Tarefa não encontrada.');
    const items = await available(prisma) ? await prisma.taskAdministrativeManifestation.findMany({
      where: { taskId: task.id },
      orderBy: { occurredAt: 'desc' },
      include: { registeredBy: { select: { id: true, name: true } } },
    }) : [];
    res.json({ data: { available: await available(prisma), items } });
  }));
  router.post('/:taskId/administrative-manifestations', auth, validate(z.object({ params, body: bodySchema })), asyncHandler(async (req, res) => {
    const { params: routeParams, body } = req.validated;
    const result = await executeIdempotent(prisma, {
      actorId: req.auth.userId, key: requireIdempotencyKey(req), payload: { routeParams, body }, status: 201,
      operation: async (tx) => {
        if (!await available(tx)) throw new AppError(503, 'ADMINISTRATIVE_MANIFESTATION_UNAVAILABLE', 'Manifestações aguardam migração.');
        if (!['SECRETARY', 'MANAGER'].includes(req.auth.roleCode)) {
          throw new AppError(403, 'ADMINISTRATIVE_MANIFESTATION_FORBIDDEN', 'Sem autorização para registrar manifestação.');
        }
        const { task } = await lockTaskPointer(tx, routeParams.taskId);
        const cycle = await tx.taskCycle.findUnique({ where: { id: task.currentCycleId } });
        if (!cycle || cycle.closedAt) throw new AppError(409, 'TASK_CYCLE_CLOSED', 'O ciclo atual está encerrado.');
        requireExpectedVersion(cycle, body.expectedVersion);
        if (req.auth.roleCode === 'MANAGER') {
          const manager = await tx.teamManager.findFirst({ where: { teamId: task.teamId, userId: req.auth.userId, endedAt: null } });
          if (!manager) throw new AppError(403, 'ADMINISTRATIVE_MANIFESTATION_FORBIDDEN', 'Gestor fora da equipe da tarefa.');
        }
        const binding = await tx.taskProcessBinding.findUnique({ where: { taskId: task.id }, include: { ruleVersion: true } });
        if (!binding?.validityEndsAt || !binding.ruleVersion.validityLeadDays) {
          throw new AppError(422, 'VALIDITY_MANIFESTATION_NOT_APPLICABLE', 'A regra não exige manifestação de vigência.');
        }
        const occurredAt = new Date(body.occurredAt);
        if (occurredAt > binding.validityEndsAt) throw new AppError(422, 'MANIFESTATION_AFTER_VIGENCY', 'A manifestação não pode ocorrer após o término da vigência.');
        const record = await tx.taskAdministrativeManifestation.create({ data: {
          id: randomUUID(), taskId: task.id, cycleId: cycle.id, registeredById: req.auth.userId,
          reference: body.reference, description: body.description, occurredAt,
        } });
        await tx.auditEvent.create({ data: {
          id: randomUUID(), actorId: req.auth.userId, entityType: 'TaskAdministrativeManifestation', entityId: record.id,
          action: 'ADMINISTRATIVE_MANIFESTATION_REGISTERED', correlationId: req.correlationId,
          afterJson: { taskId: task.id, cycleId: cycle.id, reference: body.reference, occurredAt }, reason: body.description,
        } });
        await tx.outboxEvent.create({ data: {
          id: randomUUID(), eventType: 'ADMINISTRATIVE_MANIFESTATION_REGISTERED',
          dedupeKey: `manifestation:${record.id}:REGISTERED`,
          payloadJson: { taskId: task.id, cycleId: cycle.id, manifestationId: record.id },
        } });
        return record;
      },
    });
    res.status(result.status).set('idempotency-replayed', String(result.replayed)).json({ data: result.body });
  }));
  return router;
}
