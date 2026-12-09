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
import { addAdministrativeDays } from './administrative-clock.js';
import { assertLeaveTransition, LEAVE_TYPES, REDISTRIBUTION_REASONS, validateExceptionalRedistribution } from './leave.policy.js';

const uuid = z.string().uuid();
const text = z.string().trim().min(5).max(4000);
const taskParams = z.object({ taskId: uuid });
const leaveParams = taskParams.extend({ id: uuid });
const startBody = z.object({
  expectedVersion: z.number().int().nonnegative(),
  type: z.enum(LEAVE_TYPES),
  reference: z.string().trim().min(3).max(255),
  reason: text,
  startAt: z.iso.datetime(),
  plannedReturnAt: z.iso.datetime(),
});
const returnBody = z.object({
  expectedVersion: z.number().int().nonnegative(),
  returnReason: text,
  returnedAt: z.iso.datetime(),
});
const reassignBody = z.object({
  expectedVersion: z.number().int().nonnegative(),
  newUserId: uuid,
  risk: z.enum(REDISTRIBUTION_REASONS),
  reason: text,
  authorizationReference: z.string().trim().min(3).max(255),
  restartDeadline: z.boolean().default(false),
  restartReason: z.string().trim().min(5).max(4000).optional(),
});
const denied = () => new AppError(403, 'ADMINISTRATIVE_LEAVE_FORBIDDEN', 'Sem autorização para operar afastamentos.');
const missing = () => new AppError(404, 'ADMINISTRATIVE_LEAVE_NOT_FOUND', 'Tarefa ou afastamento não encontrado.');

async function available(db) {
  const [table] = await db.$queryRaw`SELECT TABLE_NAME name FROM information_schema.TABLES
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='task_administrative_leaves'`;
  return Boolean(table);
}

async function canManage(db, actor, teamId) {
  if (actor.roleCode === 'SECRETARY') return true;
  if (actor.roleCode !== 'MANAGER') return false;
  return Boolean(await db.teamManager.findFirst({ where: { teamId, userId: actor.userId, endedAt: null } }));
}

export function createAdministrativeLeaveRouter({ prisma, config }) {
  const router = Router();
  const auth = authenticate({ prisma, config });

  router.get('/:taskId/administrative-leaves', auth, validate(z.object({ params: taskParams })), asyncHandler(async (req, res) => {
    const task = await prisma.task.findFirst({
      where: { id: req.validated.params.taskId, deletedAt: null, ...scopeWhere(req.auth) },
      select: { id: true, teamId: true },
    });
    if (!task) throw missing();
    const items = await available(prisma) ? await prisma.taskAdministrativeLeave.findMany({
      where: { taskId: task.id },
      orderBy: { startAt: 'asc' },
      include: { authority: { select: { id: true, name: true } }, returnAuthority: { select: { id: true, name: true } } },
    }) : [];
    res.json({ data: { available: await available(prisma), items } });
  }));

  for (const [path, schema, action] of [
    ['/:taskId/administrative-leaves', z.object({ params: taskParams, body: startBody }), 'START'],
    ['/:taskId/administrative-leaves/:id/return', z.object({ params: leaveParams, body: returnBody }), 'RETURN'],
    ['/:taskId/administrative-leaves/:id/reassign', z.object({ params: leaveParams, body: reassignBody }), 'REASSIGN'],
  ]) {
    router.post(path, auth, validate(schema), asyncHandler(async (req, res) => {
      const { params, body } = req.validated;
      const result = await executeIdempotent(prisma, {
        actorId: req.auth.userId, key: requireIdempotencyKey(req), payload: { path, params, body },
        status: action === 'START' ? 201 : 200,
        operation: async (tx) => {
          if (!await available(tx)) throw new AppError(503, 'ADMINISTRATIVE_LEAVE_UNAVAILABLE', 'Afastamentos aguardam migração.');
          if (!['SECRETARY', 'MANAGER'].includes(req.auth.roleCode)) throw denied();
          const { task, parentCycle } = await lockTaskPointer(tx, params.taskId);
          if (!await canManage(tx, req.auth, task.teamId)) throw denied();
          if (parentCycle?.closedAt) throw new AppError(409, 'PARENT_CYCLE_CLOSED', 'O ciclo principal está encerrado.');
          const cycle = await tx.taskCycle.findUnique({
            where: { id: task.currentCycleId },
            include: { assignments: { where: { endedAt: null } } },
          });
          if (!cycle || cycle.closedAt) throw new AppError(409, 'TASK_CYCLE_CLOSED', 'O ciclo atual está encerrado.');
          requireExpectedVersion(cycle, body.expectedVersion);
          const assignment = cycle.assignments[0];

          if (action === 'START') {
            if (!assignment) throw new AppError(409, 'ASSIGNMENT_NOT_CURRENT', 'Não há responsável atual para registrar afastamento.');
            const startAt = new Date(body.startAt);
            const plannedReturnAt = new Date(body.plannedReturnAt);
            if (plannedReturnAt <= startAt) throw new AppError(422, 'INVALID_LEAVE_PERIOD', 'O retorno previsto deve ser posterior ao início.');
            if (!LEAVE_TYPES.includes(body.type)) throw new AppError(422, 'INVALID_LEAVE_TYPE', 'Tipo de afastamento inválido.');
            const record = await tx.taskAdministrativeLeave.create({ data: {
              id: randomUUID(), taskId: task.id, cycleId: cycle.id, assignmentId: assignment.id,
              authorityId: req.auth.userId, type: body.type, reference: body.reference,
              reason: body.reason, startAt, plannedReturnAt,
            } });
            await tx.auditEvent.create({ data: {
              id: randomUUID(), actorId: req.auth.userId, entityType: 'TaskAdministrativeLeave', entityId: record.id,
              action: 'ADMINISTRATIVE_LEAVE_STARTED', correlationId: req.correlationId,
              afterJson: { taskId: task.id, cycleId: cycle.id, assignmentId: assignment.id, type: body.type, startAt, plannedReturnAt },
              reason: body.reason,
            } });
            await tx.outboxEvent.create({ data: {
              id: randomUUID(), eventType: 'ADMINISTRATIVE_LEAVE_STARTED',
              dedupeKey: `leave:${record.id}:STARTED`, payloadJson: { taskId: task.id, leaveId: record.id, cycleId: cycle.id },
            } });
            return record;
          }

          const record = await tx.taskAdministrativeLeave.findFirst({ where: { id: params.id, taskId: task.id, cycleId: cycle.id } });
          assertLeaveTransition(record, action);
          if (action === 'RETURN') {
            const returnedAt = new Date(body.returnedAt);
            if (returnedAt < record.startAt) throw new AppError(422, 'INVALID_RETURN_DATE', 'O retorno não pode anteceder o afastamento.');
            const updated = await tx.taskAdministrativeLeave.update({ where: { id: record.id }, data: {
              returnedAt, returnReason: body.returnReason, returnAuthorityId: req.auth.userId,
            } });
            await tx.auditEvent.create({ data: {
              id: randomUUID(), actorId: req.auth.userId, entityType: 'TaskAdministrativeLeave', entityId: record.id,
              action: 'ADMINISTRATIVE_LEAVE_RETURNED', correlationId: req.correlationId,
              beforeJson: { returnedAt: null }, afterJson: { returnedAt }, reason: body.returnReason,
            } });
            await tx.outboxEvent.create({ data: {
              id: randomUUID(), eventType: 'ADMINISTRATIVE_LEAVE_RETURNED',
              dedupeKey: `leave:${record.id}:RETURNED`, payloadJson: { taskId: task.id, leaveId: record.id, returnedAt },
            } });
            return updated;
          }

          validateExceptionalRedistribution(body);
          const newUser = await tx.user.findFirst({
            where: { id: body.newUserId, isActive: true, deletedAt: null, memberships: { some: { teamId: task.teamId, leftAt: null } } },
          });
          if (!newUser) throw new AppError(422, 'REDISTRIBUTION_USER_INVALID', 'O novo responsável precisa pertencer à equipe.');
          const old = await tx.taskAssignment.findUnique({ where: { id: record.assignmentId } });
          if (!old || old.endedAt) throw new AppError(409, 'ASSIGNMENT_NOT_CURRENT', 'A atribuição original não está ativa.');
          const now = new Date();
          await tx.taskAssignment.update({ where: { id: old.id }, data: { endedAt: now, endReason: 'REASSIGNED' } });
          const created = await tx.taskAssignment.create({ data: {
            id: randomUUID(), cycleId: cycle.id, userId: newUser.id, assignedById: req.auth.userId,
            assignedAt: now, acceptanceDeadlineAt: body.restartDeadline ? now : old.acceptanceDeadlineAt,
          } });
          if (body.restartDeadline) {
            await tx.taskCycle.update({ where: { id: cycle.id }, data: { status: 'AWAITING_ACCEPTANCE', version: { increment: 1 } } });
            const binding = await tx.taskProcessBinding.findUnique({ where: { taskId: task.id }, include: { ruleVersion: true, calendarVersion: { include: { calendar: true, schedules: true, exceptions: true } } } });
            if (binding?.analysisStartAt && binding.ruleVersion.analysisDays) {
              await tx.taskProcessBinding.update({ where: { taskId: task.id }, data: {
                analysisStartAt: now,
                originalDeadlineAt: addAdministrativeDays({
                  start: now, days: binding.ruleVersion.analysisDays,
                  version: binding.calendarVersion, unit: binding.ruleVersion.unit,
                }),
              } });
              await tx.deadlineChange.create({ data: {
                id: randomUUID(), cycleId: cycle.id, oldDeadlineAt: binding.originalDeadlineAt,
                newDeadlineAt: addAdministrativeDays({ start: now, days: binding.ruleVersion.analysisDays, version: binding.calendarVersion, unit: binding.ruleVersion.unit }),
                kind: 'ADMINISTRATIVE', reason: body.restartReason, changedById: req.auth.userId,
              } });
            }
          }
          await tx.auditEvent.create({ data: {
            id: randomUUID(), actorId: req.auth.userId, entityType: 'TaskAssignment', entityId: created.id,
            action: 'TASK_REASSIGNED_DURING_ADMINISTRATIVE_LEAVE', correlationId: req.correlationId,
            beforeJson: { assignmentId: old.id, userId: old.userId },
            afterJson: { assignmentId: created.id, userId: newUser.id, risk: body.risk, restartDeadline: body.restartDeadline },
            reason: body.reason,
          } });
          await tx.outboxEvent.create({ data: {
            id: randomUUID(), eventType: 'TASK_REASSIGNED_DURING_ADMINISTRATIVE_LEAVE',
            dedupeKey: `leave:${record.id}:REASSIGN:${created.id}`,
            payloadJson: { taskId: task.id, leaveId: record.id, previousAssignmentId: old.id, assignmentId: created.id },
          } });
          return { leaveId: record.id, assignmentId: created.id, userId: newUser.id, restartDeadline: body.restartDeadline };
        },
      });
      res.status(result.status).set('idempotency-replayed', String(result.replayed)).json({ data: result.body });
    }));
  }
  return router;
}
