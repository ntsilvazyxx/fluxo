import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/authenticate.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../shared/http/async-handler.js';
import { AppError } from '../../shared/errors/app-error.js';
import { executeIdempotent, requireIdempotencyKey } from '../../shared/http/idempotency.js';
import { scopeWhere, lockTaskPointer } from '../tasks/task.service.js';
import { requireExpectedVersion } from '../tasks/task.policy.js';
import { createAttachmentService } from '../attachments/attachment.service.js';
import { addAdministrativeDays, administrativeBalance, administrativeValidity } from '../deadline/administrative-clock.js';
import { accessConflict, nextDiligenceState, nextDiligenceStep, openStatuses } from './diligence.policy.js';

const uuid = z.string().uuid();
const taskParams = z.object({ taskId: uuid });
const eventParams = taskParams.extend({ id: uuid });
const details = z.string().trim().min(5).max(10000);
const common = {
  expectedVersion: z.number().int().nonnegative(),
  details,
  stagedIds: z.array(uuid).max(30).default([]),
};
const draft = z.object({
  params: taskParams, body: z.object({
    ...common, recipientType: z.enum(['INTERNAL','EXTERNAL']), recipientId: uuid.optional(),
    recipientName: z.string().trim().min(3).max(160),
    recipientEmail: z.email().max(254).optional(),
  }).refine(({ recipientType, recipientId }) => (recipientType === 'INTERNAL') === Boolean(recipientId)),
});
const event = z.object({
  params: eventParams, body: z.object({
    ...common, kind: z.enum(['SEND','RECEIVE','RESPOND','CLOSE_MET','CLOSE_UNMET','CANCEL']),
    officialReference: z.string().trim().min(3).max(255).optional(),
    occurredAt: z.iso.datetime().optional(),
  }),
});
const person = { select: { id: true, name: true } };
const calendar = { include: { calendar: true, schedules: true, exceptions: true } };
const missing = () => new AppError(404, 'DILIGENCE_NOT_FOUND', 'Tarefa ou diligência não encontrada.');
const denied = () => new AppError(403, 'DILIGENCE_FORBIDDEN', 'Sem autorização para este evento.');

async function available(db) {
  const [{ count }] = await db.$queryRaw`SELECT COUNT(*) count FROM information_schema.TABLES
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('task_diligences','task_diligence_events','task_diligence_attachments','task_process_bindings')`;
  return Number(count) === 4;
}

const managerial = (actor) => ['SECRETARY','MANAGER'].includes(actor.roleCode);
const initialRecord = (tx, taskId) => tx.taskProcessBinding.findUnique({
  where: { taskId }, include: { ruleVersion: { include: { steps: { orderBy: { position: 'asc' } } } }, calendarVersion: calendar },
});

function suspension(item, binding) {
  if (!item.suspendFrom) return [];
  // Quando a regra permite retomar no vencimento, o relógio independe de
  // lançamento posterior. A última diligência nunca suspende indefinidamente.
  const hardEnd = binding.ruleVersion.timeoutPolicy === 'RESUME_AT_DEADLINE' ||
    item.ordinal === binding.ruleVersion.steps.length;
  const endAt = hardEnd && item.dueAt && (!item.suspendUntil || item.suspendUntil > item.dueAt)
    ? item.dueAt : item.suspendUntil;
  return [{ startAt: item.suspendFrom, endAt }];
}

export function createDiligenceRouter({ prisma, config, taskFiles }) {
  const router = Router();
  const auth = authenticate({ prisma, config });
  const attachments = createAttachmentService({ prisma, taskFiles });

  router.get('/diligences/inbox', auth, asyncHandler(async (req, res) => {
    const actor = req.auth;
    const items = await available(prisma) ? await prisma.taskDiligence.findMany({
      where: {
        recipientId: actor.userId, recipientType: 'INTERNAL', status: { in: ['SENT','WAITING_RESPONSE'] },
        task: { deletedAt: null, team: { OR: [
          { memberships: { some: { userId: actor.userId, leftAt: null } } },
          { managers: { some: { userId: actor.userId, endedAt: null } } },
        ] } },
        cycle: { closedAt: null, currentForTask: { is: { deletedAt: null } } },
      },
      orderBy: { dueAt: 'asc' }, take: 50,
      select: { id: true, taskId: true, ordinal: true, status: true, dueAt: true,
        cycle: { select: { version: true } }, events: {
          where: { kind: 'SEND' }, take: 1, select: { details: true, officialReference: true },
        } },
    }) : [];
    res.json({ data: { items } });
  }));

  router.get('/diligences/overview', auth, validate(z.object({
    query: z.object({
      teamId: uuid.optional(), processTypeId: uuid.optional(), responsibleId: uuid.optional(),
      status: z.enum([...openStatuses, 'CLOSED_MET', 'CLOSED_UNMET', 'CANCELLED']).optional(),
      filter: z.enum(['open','overdue','response','pendingClose']).optional(),
      page: z.coerce.number().int().min(1).max(10000).default(1),
    }),
  })), asyncHandler(async (req, res) => {
    if (!await available(prisma)) return res.json({ data: { available: false, items: [], total: 0 } });
    const { teamId, processTypeId, responsibleId, status, filter, page } = req.validated.query;
    const taskScope = {
      deletedAt: null, ...scopeWhere(req.auth), ...(teamId && { teamId }),
      AND: responsibleId ? [{ currentCycle: { assignments: { some: { userId: responsibleId, endedAt: null } } } }] : [],
    };
    const due = { dueAt: { lt: new Date() }, status: { in: ['SENT','WAITING_RESPONSE'] } };
    const filters = { open: { status: { in: openStatuses } }, overdue: due, response: { status: 'RESPONSE_RECORDED' },
      pendingClose: { OR: [due, { status: 'RESPONSE_RECORDED' }] } };
    const where = {
      task: { is: taskScope },
      ...(processTypeId && { ruleVersion: { action: { processTypeId } } }),
      AND: [...(status ? [{ status }] : []), ...(filter ? [filters[filter]] : [])],
    };
    const [items, total] = await Promise.all([
      prisma.taskDiligence.findMany({
        where, skip: (page - 1) * 25, take: 25, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true, taskId: true, status: true, ordinal: true, dueAt: true, cycle: { select: { title: true } },
          task: { select: { team: { select: { name: true } } } } },
      }),
      prisma.taskDiligence.count({ where }),
    ]);
    res.json({ data: { available: true, items, total } });
  }));

  router.get('/:taskId/diligences', auth, validate(z.object({ params: taskParams })), asyncHandler(async (req, res) => {
    const { taskId } = req.validated.params;
    const actor = req.auth;
    const task = await prisma.task.findFirst({
      where: { id: taskId, deletedAt: null, ...scopeWhere(actor) },
      select: { teamId: true, currentCycle: { select: {
        id: true, status: true, version: true, closedAt: true, assignments: {
          where: { endedAt: null }, select: { userId: true },
        },
      } } },
    });
    if (!task) throw missing();
    const binding = await available(prisma) ? await initialRecord(prisma, taskId) : null;
    if (!binding) return res.json({ data: { applicable: false, items: [] } });
    const cycle = task.currentCycle;
    const inProgress = Boolean(cycle && !cycle.closedAt && cycle.status === 'IN_PROGRESS');
    const canWork = inProgress && (managerial(actor) || cycle.assignments.some(({ userId }) => userId === actor.userId));
    const all = await prisma.taskDiligence.findMany({
      where: { taskId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: { events: { orderBy: { createdAt: 'asc' }, include: {
        actor: person, attachments: { select: { attachment: { select: { id: true, originalName: true, deletedAt: true } } } },
      } } },
    });
    const now = new Date();
    const rule = binding.ruleVersion;
    const recipients = canWork ? await prisma.user.findMany({
      where: { isActive: true, deletedAt: null, OR: [
        { memberships: { some: { teamId: task.teamId, leftAt: null } } },
        { managedTeams: { some: { teamId: task.teamId, endedAt: null } } },
      ] },
      ...person, orderBy: { name: 'asc' },
    }) : [];
    const validFrom = binding.analysisStartAt;
    const leaveSuspensions = await prisma.taskAdministrativeLeave?.findMany({
      where: { taskId },
      select: { startAt: true, returnedAt: true },
    }) ?? [];
    const returnSuspensions = cycle ? await prisma.taskRequest?.findMany({
      where: { cycleId: cycle.id, type: 'RETURN', status: 'APPROVED' },
      select: { pauseIntervals: { select: { startedAt: true, endedAt: true } } },
    }) ?? [] : [];
    const extraSuspensions = [
      ...leaveSuspensions.map((item) => ({ startAt: item.startAt, endAt: item.returnedAt })),
      ...returnSuspensions.flatMap((item) => item.pauseIntervals.map((pause) =>
        ({ startAt: pause.startedAt, endAt: pause.endedAt }))),
    ];
    const balance = validFrom ? administrativeBalance({
      start: validFrom, observedAt: now, days: rule.analysisDays, version: binding.calendarVersion,
      unit: rule.unit,
      suspensions: [...all.flatMap((item) => suspension(item, binding)), ...extraSuspensions],
    }) : null;
    const validity = binding.validityEndsAt && rule.validityLeadDays ? administrativeValidity({
      endsAt: binding.validityEndsAt, leadDays: rule.validityLeadDays, noticeDays: rule.noticeBeforeDays,
      version: binding.calendarVersion, observedAt: now,
    }) : null;
    res.json({ data: {
      applicable: true, version: cycle?.version, canWork, canManage: canWork && managerial(actor), recipients,
      canDraft: canWork && Boolean(validFrom) && !all.some((item) => openStatuses.includes(item.status)) &&
        all.filter((item) => item.ordinal !== null).length < rule.steps.length,
      max: rule.steps.length, used: all.filter((item) => item.ordinal !== null).length,
      originalDeadlineAt: binding.originalDeadlineAt, validityEndsAt: binding.validityEndsAt, validity, balance,
      items: all.map(({ recipientEmail: _email, ...item }) => ({ ...item,
        overdue: ['SENT','WAITING_RESPONSE'].includes(item.status) && item.dueAt < now,
        current: item.cycleId === cycle?.id,
      })),
    } });
  }));

  for (const [path, schema, creating] of [
    ['/:taskId/diligences', draft, true],
    ['/:taskId/diligences/:id/events', event, false],
  ]) {
    router.post(path, auth, validate(schema), asyncHandler(async (req, res) => {
      const { params, body } = req.validated;
      const actor = req.auth;
      const result = await executeIdempotent(prisma, {
        actorId: actor.userId, key: requireIdempotencyKey(req), payload: { path, params, body }, status: creating ? 201 : 200,
        operation: async (tx) => {
          const visible = await tx.task.findFirst({
            where: { id: params.taskId, deletedAt: null, ...scopeWhere(actor) }, select: { id: true },
          });
          const receiving = !creating && body.kind === 'RECEIVE' && !body.stagedIds.length &&
            !body.occurredAt && await available(tx) && await tx.taskDiligence.findFirst({
              where: {
                id: params.id, taskId: params.taskId, recipientId: actor.userId, recipientType: 'INTERNAL',
                task: { deletedAt: null, team: { OR: [
                  { memberships: { some: { userId: actor.userId, leftAt: null } } },
                  { managers: { some: { userId: actor.userId, endedAt: null } } },
                ] } },
              }, select: { id: true, cycleId: true },
            });
          if (!visible && !receiving) throw missing();
          const { task, parentCycle } = await lockTaskPointer(tx, params.taskId);
          const cycle = await tx.taskCycle.findUniqueOrThrow({
            where: { id: task.currentCycleId }, include: { assignments: { where: { endedAt: null }, select: { userId: true } } },
          });
          if (cycle.closedAt || parentCycle?.closedAt || cycle.status !== 'IN_PROGRESS') throw accessConflict('O ciclo precisa estar em andamento.');
          requireExpectedVersion(cycle, body.expectedVersion);
          if (!await available(tx)) throw new AppError(503, 'DILIGENCE_UNAVAILABLE', 'Diligências aguardam migração.');
          const binding = await initialRecord(tx, task.id);
          if (!binding?.analysisStartAt) throw accessConflict('A tarefa ainda não tem prazo administrativo iniciado.');
          if (actor.roleCode === 'ADMIN_MASTER') throw denied();
          if (!managerial(actor) && receiving?.cycleId !== cycle.id &&
            !cycle.assignments.some(({ userId }) => userId === actor.userId)) throw denied();
          const kind = creating ? 'DRAFTED' : body.kind;
          if (['SEND','CANCEL','CLOSE_MET','CLOSE_UNMET'].includes(kind) && !managerial(actor)) throw denied();
          const now = new Date();
          const when = body.occurredAt ? new Date(body.occurredAt) : now;
          if (when > now || when < cycle.openedAt || when < binding.analysisStartAt) throw accessConflict('Data oficial fora do ciclo.');
          if (body.occurredAt && !managerial(actor)) throw denied();
          const existing = await tx.taskDiligence.findMany({ where: { taskId: task.id } });
          const consumed = existing.filter((item) => item.ordinal !== null).length;
          let record;
          if (creating) {
            const step = nextDiligenceStep(binding.ruleVersion.steps, consumed, existing.some((item) => openStatuses.includes(item.status)));
            if (body.recipientId) {
              const recipient = await tx.user.findFirst({ where: {
                id: body.recipientId, isActive: true, deletedAt: null, OR: [
                  { memberships: { some: { teamId: task.teamId, leftAt: null } } },
                  { managedTeams: { some: { teamId: task.teamId, endedAt: null } } },
                ],
              } });
              if (!recipient) throw denied();
            }
            record = await tx.taskDiligence.create({ data: {
              id: randomUUID(), taskId: task.id, cycleId: cycle.id, ruleVersionId: binding.ruleVersionId,
              createdById: actor.userId, recipientType: body.recipientType, recipientId: body.recipientId,
              recipientName: body.recipientName, recipientEmail: body.recipientEmail,
              status: 'DRAFT', days: step.days, unit: step.unit,
            } });
          } else {
            const current = existing.find((item) => item.id === params.id && item.cycleId === cycle.id);
            if (!current) throw missing();
            if ((current.sentAt && when < current.sentAt) ||
              (current.receivedAt && when < current.receivedAt) ||
              (current.responseAt && when < current.responseAt)) throw accessConflict('A data conflita com eventos anteriores.');
            const status = nextDiligenceState(current.status, kind, { dueAt: current.dueAt, now: when });
            if (['SEND','RESPOND'].includes(kind) && !body.officialReference) throw accessConflict('Informe a referência oficial.');
            const change = { status };
            if (kind === 'SEND') {
              const step = nextDiligenceStep(binding.ruleVersion.steps, consumed, existing.some((item) =>
                item.id !== current.id && openStatuses.includes(item.status)));
              Object.assign(change, {
                sentAt: when, dueAt: addAdministrativeDays({ start: when, days: step.days, version: binding.calendarVersion, unit: step.unit }),
                ordinal: step.position, days: step.days, unit: step.unit,
                suspendFrom: binding.ruleVersion.suspendOnDispatch ? when : null,
              });
            }
            if (kind === 'RECEIVE') change.receivedAt = when;
            if (kind === 'RESPOND') change.responseAt = when;
            if (current.suspendFrom && !current.suspendUntil && ['RESPOND','CANCEL','CLOSE_MET','CLOSE_UNMET'].includes(kind)) {
              change.suspendUntil = when;
            }
            record = await tx.taskDiligence.update({ where: { id: current.id }, data: change });
          }

          const eventId = randomUUID();
          await tx.taskDiligenceEvent.create({ data: {
            id: eventId, diligenceId: record.id, actorId: actor.userId, kind,
            details: body.details, officialReference: body.officialReference, occurredAt: when,
          } });
          const files = await attachments.claimExecution(tx, actor.userId, cycle.id, body.stagedIds, task.id);
          if (files.length) await tx.taskDiligenceAttachment.createMany({ data: files.map(({ id }) => ({ eventId, attachmentId: id })) });
          await tx.auditEvent.create({ data: {
            id: randomUUID(), actorId: actor.userId, entityType: 'TaskDiligence', entityId: record.id,
            action: 'DILIGENCE_' + kind, reason: body.details, correlationId: req.correlationId,
            afterJson: { eventId, taskId: task.id, cycleId: cycle.id, status: record.status, attachmentIds: files.map(({ id }) => id) },
          } });
          if (kind !== 'DRAFTED') await tx.outboxEvent.create({ data: {
            id: randomUUID(), eventType: 'DILIGENCE_' + kind, dedupeKey: 'diligence:' + eventId,
            payloadJson: { taskId: task.id, diligenceId: record.id, cycleId: cycle.id },
          } });
          return { id: record.id, status: record.status, eventId };
        },
      });
      res.status(result.status).set('idempotency-replayed', String(result.replayed)).json({ data: result.body });
    }));
  }
  return router;
}
