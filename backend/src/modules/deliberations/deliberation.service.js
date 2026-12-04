import { randomUUID } from 'node:crypto';
import { AppError } from '../../shared/errors/app-error.js';
import { executeIdempotent } from '../../shared/http/idempotency.js';
import { lockTaskPointer, scopeWhere } from '../tasks/task.service.js';
import { requireExpectedVersion } from '../tasks/task.policy.js';
import { assertDeliberationTransition, isAuthority } from './deliberation.policy.js';

const missing = () => new AppError(404, 'DELIBERATION_NOT_FOUND', 'Tarefa ou deliberação não encontrada.');
const forbidden = () => new AppError(403, 'DELIBERATION_FORBIDDEN', 'Sem autorização para esta ação.');
const person = { select: { id: true, name: true } };
const authorityWhere = (teamId) => ({
  isActive: true, deletedAt: null,
  OR: [
    { role: { code: 'SECRETARY' } },
    { role: { code: 'MANAGER' }, managedTeams: { some: { teamId, endedAt: null } } },
  ],
});

async function available(db) {
  const [{ count }] = await db.$queryRaw`SELECT COUNT(*) AS count FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('task_deliberations','task_deliberation_events','task_deliberation_attachments')`;
  return Number(count) === 3;
}

export function createDeliberationService(prisma, attachments) {
  return {
    async pending(actor) {
      if (!isAuthority(actor, true) || !await available(prisma)) return [];
      const rows = await prisma.taskDeliberation.findMany({
        where: {
          authorityId: actor.userId, status: 'PENDING',
          cycle: { closedAt: null, status: 'IN_PROGRESS', currentForTask: { is: { deletedAt: null, ...scopeWhere(actor) } } },
        },
        orderBy: { createdAt: 'asc' }, take: 50,
        select: { id: true, cycle: { select: { title: true, taskId: true } }, requestedBy: person },
      });
      return rows.map(({ id, cycle, requestedBy }) => ({ id, taskId: cycle.taskId, title: cycle.title, requestedBy }));
    },

    async list(actor, taskId) {
      const task = await prisma.task.findFirst({
        where: { id: taskId, deletedAt: null, ...scopeWhere(actor) },
        select: { teamId: true, currentCycle: { select: {
          id: true, version: true, status: true, closedAt: true,
          assignments: { where: { userId: actor.userId, endedAt: null }, select: { id: true } },
        } } },
      });
      if (!task) throw missing();
      if (!await available(prisma)) return { available: false, items: [], authorities: [] };
      const cycle = task.currentCycle;
      const canRequest = actor.roleCode === 'TECHNICIAN' && cycle?.status === 'IN_PROGRESS' &&
        !cycle.closedAt && cycle.assignments.length > 0;
      const [rows, authorities] = await Promise.all([
        prisma.taskDeliberation.findMany({
          where: { cycle: { taskId } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          include: {
            requestedBy: person, authority: person,
            events: { orderBy: { sequence: 'asc' }, include: {
              actor: person, attachments: { select: { attachment: { select: { id: true, originalName: true, deletedAt: true } } } },
            } },
          },
        }),
        canRequest ? prisma.user.findMany({ where: authorityWhere(task.teamId), ...person, orderBy: { name: 'asc' } }) : [],
      ]);
      return {
        available: true, canRequest, authorities, version: cycle?.version,
        items: rows.map((row) => ({
          ...row,
          canDecide: row.cycleId === cycle?.id && !cycle.closedAt && cycle.status === 'IN_PROGRESS' && row.status === 'PENDING' &&
            row.authorityId === actor.userId && isAuthority(actor, true),
          canResubmit: Boolean(canRequest && row.cycleId === cycle.id && row.requestedById === actor.userId &&
            row.status === 'NEEDS_COMPLEMENT'),
        })),
      };
    },

    write(request, { taskId, id }, input, kind, key) {
      const actor = request.auth;
      return executeIdempotent(prisma, {
        actorId: actor.userId, key, payload: { taskId, id, kind, input }, status: kind === 'request' ? 201 : 200,
        operation: async (tx) => {
          const visible = await tx.task.findFirst({ where: { id: taskId, deletedAt: null, ...scopeWhere(actor) }, select: { id: true } });
          if (!visible) throw missing();
          const { task, parentCycle } = await lockTaskPointer(tx, taskId);
          const cycle = await tx.taskCycle.findUniqueOrThrow({
            where: { id: task.currentCycleId }, include: { assignments: { where: { endedAt: null }, select: { userId: true } } },
          });
          if (cycle.closedAt || parentCycle?.closedAt || cycle.status !== 'IN_PROGRESS') {
            throw new AppError(409, 'DELIBERATION_CYCLE_CLOSED', 'A deliberação exige um ciclo em andamento.');
          }
          requireExpectedVersion(cycle, input.expectedVersion);
          if (!await available(tx)) throw new AppError(503, 'DELIBERATION_UNAVAILABLE', 'As deliberações aguardam a migração.');
          if (kind !== 'decide' && (actor.roleCode !== 'TECHNICIAN' ||
            !cycle.assignments.some(({ userId }) => userId === actor.userId))) throw forbidden();

          let record;
          let eventKind;
          if (kind === 'request') {
            const authority = await tx.user.findFirst({ where: { ...authorityWhere(task.teamId), id: input.authorityId }, select: { id: true } });
            if (!authority) throw forbidden();
            record = await tx.taskDeliberation.create({ data: {
              id: randomUUID(), cycleId: cycle.id, requestedById: actor.userId, authorityId: authority.id, status: 'PENDING',
            } });
            eventKind = 'REQUESTED';
          } else {
            record = await tx.taskDeliberation.findFirst({ where: { id, cycleId: cycle.id } });
            if (!record) throw missing();
            if (kind === 'decide') {
              const authorized = await tx.user.findFirst({ where: { ...authorityWhere(task.teamId), id: actor.userId }, select: { id: true } });
              if (record.authorityId !== actor.userId || !authorized) throw forbidden();
            } else if (record.requestedById !== actor.userId) {
              throw forbidden();
            }
            if (kind === 'resubmit' && !await tx.user.findFirst({
              where: { ...authorityWhere(task.teamId), id: record.authorityId }, select: { id: true },
            })) throw forbidden();
            eventKind = kind === 'decide' ? input.decision : 'RESUBMITTED';
            const status = assertDeliberationTransition(record.status, eventKind);
            await tx.taskDeliberation.update({ where: { id }, data: { status } });
            record.status = status;
          }

          const eventId = randomUUID();
          const sequence = 1 + await tx.taskDeliberationEvent.count({ where: { deliberationId: record.id } });
          await tx.taskDeliberationEvent.create({ data: {
            id: eventId, deliberationId: record.id, actorId: actor.userId, kind: eventKind, sequence,
            description: input.description ?? '', reason: input.reason,
          } });
          const files = await attachments.claimExecution(tx, actor.userId, cycle.id, input.stagedIds, taskId);
          if (files.length) await tx.taskDeliberationAttachment.createMany({
            data: files.map(({ id: attachmentId }) => ({ eventId, attachmentId })),
          });
          await tx.auditEvent.create({ data: {
            id: randomUUID(), actorId: actor.userId, entityType: 'TaskDeliberation', entityId: record.id,
            action: 'DELIBERATION_' + eventKind, reason: input.reason, correlationId: request.correlationId,
            afterJson: { eventId, taskId, cycleId: cycle.id, status: record.status, attachmentIds: files.map(({ id }) => id) },
          } });
          const recipientId = kind === 'decide' ? record.requestedById : record.authorityId;
          await tx.outboxEvent.create({ data: {
            id: randomUUID(), eventType: 'DELIBERATION_' + eventKind, dedupeKey: 'deliberation:' + eventId,
            payloadJson: { taskId, cycleId: cycle.id, deliberationId: record.id, recipientId },
          } });
          return { id: record.id, status: record.status, eventId };
        },
      });
    },
  };
}
