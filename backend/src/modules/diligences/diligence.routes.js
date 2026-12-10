import { pipeline } from 'node:stream/promises';
import { inspectAttachment } from '../attachments/attachment.validation.js';
import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { canAdminOpenDiligence } from '../../config/features.js';
import { authenticate } from '../../middlewares/authenticate.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../shared/http/async-handler.js';
import { AppError } from '../../shared/errors/app-error.js';
import { executeIdempotent, requireIdempotencyKey } from '../../shared/http/idempotency.js';
import { scopeWhere, lockTaskPointer } from '../tasks/task.service.js';
import { activeDeadlineAt, requireExpectedVersion } from '../tasks/task.policy.js';
import { createAttachmentService } from '../attachments/attachment.service.js';
import { addAdministrativeDays, administrativeBalance, administrativeValidity } from '../deadline/administrative-clock.js';
import { accessConflict, netSuspensionMilliseconds, nextDiligenceState, nextDiligenceStep, openStatuses } from './diligence.policy.js';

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
    ...common,
    ruleSetId: uuid.optional(),
    recipientType: z.enum(['INTERNAL', 'EXTERNAL']),
    recipientId: uuid.optional(),
    recipientName: z.string().trim().min(3).max(160),
    recipientEmail: z.email().max(254).optional(),
    sendImmediately: z.boolean().optional(),
  }).refine(({ recipientType, recipientId }) => (recipientType === 'INTERNAL') === Boolean(recipientId)),
});
const event = z.object({
  params: eventParams, body: z.object({
    ...common,
    kind: z.enum(['SEND', 'RECEIVE', 'RESPOND', 'CLOSE_MET', 'CLOSE_UNMET', 'CANCEL']),
    officialReference: z.string().trim().min(3).max(255).optional(),
    occurredAt: z.iso.datetime().optional(),
  }),
});
const person = { select: { id: true, name: true } };
const calendar = { include: { calendar: true, schedules: true, exceptions: true } };
const defaultCalendarFallback = {
  calendar: { timezone: 'America/Cuiaba' },
  schedules: [1, 2, 3, 4, 5].map((dayOfWeek) => ({ dayOfWeek, startTime: '08:00', endTime: '18:00', isWorkingDay: true })),
  exceptions: [],
};
const missing = () => new AppError(404, 'DILIGENCE_NOT_FOUND', 'Tarefa ou diligência não encontrada.');
const denied = () => new AppError(403, 'DILIGENCE_FORBIDDEN', 'Sem autorização para este evento.');

async function available(db) {
  const [{ count }] = await db.$queryRaw`SELECT COUNT(*) count FROM information_schema.TABLES
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('task_diligences','task_diligence_events','task_diligence_attachments')`;
  return Number(count) === 3;
}

async function hasRuleSetsTable(db) {
  if (!db.diligenceRuleSet) return false;
  const [{ count }] = await db.$queryRaw`SELECT COUNT(*) count FROM information_schema.TABLES
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('diligence_rule_sets','diligence_rule_steps')`;
  return Number(count) === 2;
}

async function hasBindingsTable(db) {
  const [{ count }] = await db.$queryRaw`SELECT COUNT(*) count FROM information_schema.TABLES
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='task_process_bindings'`;
  return Number(count) === 1;
}

const managerial = (actor) => ['SECRETARY', 'MANAGER'].includes(actor.roleCode);
const initialRecord = async (tx, taskId) => (
  await hasBindingsTable(tx)
    ? tx.taskProcessBinding.findUnique({
      where: { taskId },
      include: { ruleVersion: { include: { steps: { orderBy: { position: 'asc' } } } }, calendarVersion: calendar },
    })
    : null
);

async function resolveTeamCalendar(tx, teamId) {
  const wc = await tx.workCalendar.findUnique({
    where: { teamId },
    include: { activeVersion: calendar },
  });
  return wc?.activeVersion ?? defaultCalendarFallback;
}

async function resolveRuleForCycle(tx, { cycle, binding, now, requestedRuleSetId }) {
  const ruleSetsReady = await hasRuleSetsTable(tx);
  if (cycle?.diligenceRuleSetId && ruleSetsReady) {
    if (requestedRuleSetId && requestedRuleSetId !== cycle.diligenceRuleSetId) {
      throw accessConflict('A regra de diligência já está vinculada ao ciclo atual e não pode ser alterada.');
    }
    const bound = await tx.diligenceRuleSet.findUnique({
      where: { id: cycle.diligenceRuleSetId },
      include: { steps: { orderBy: { position: 'asc' } } },
    });
    if (bound) return { source: 'ruleSet', ruleSet: bound, steps: bound.steps, max: bound.maxDiligences, suspendOnDispatch: bound.suspendOnDispatch, timeoutPolicy: bound.timeoutPolicy, availableRuleSets: [] };
  }

  if (binding?.ruleVersion) {
    return {
      source: 'legacyBinding',
      ruleVersion: binding.ruleVersion,
      steps: binding.ruleVersion.steps,
      max: binding.ruleVersion.steps.length,
      suspendOnDispatch: binding.ruleVersion.suspendOnDispatch,
      timeoutPolicy: binding.ruleVersion.timeoutPolicy,
      availableRuleSets: [],
    };
  }

  if (!ruleSetsReady) return null;
  const approvedSets = await tx.diligenceRuleSet.findMany({
    where: { status: 'APPROVED', effectiveFrom: { lte: now } },
    include: { steps: { orderBy: { position: 'asc' } } },
    orderBy: [{ isDefault: 'desc' }, { version: 'desc' }, { createdAt: 'asc' }],
  });
  const chosen = requestedRuleSetId
    ? approvedSets.find((s) => s.id === requestedRuleSetId)
    : approvedSets.find((s) => s.isDefault) ?? approvedSets[0];
  if (!chosen) return null;
  return {
    source: 'ruleSet',
    ruleSet: chosen,
    steps: chosen.steps,
    max: chosen.maxDiligences,
    suspendOnDispatch: chosen.suspendOnDispatch,
    timeoutPolicy: chosen.timeoutPolicy,
    availableRuleSets: approvedSets.map(({ id, code, name, version, maxDiligences, suspendOnDispatch, timeoutPolicy, isDefault, steps }) => ({
      id, code, name, version, maxDiligences, suspendOnDispatch, timeoutPolicy, isDefault, steps,
    })),
  };
}

function suspension(item, rule) {
  if (!item.suspendFrom) return [];
  const hardEnd = rule.timeoutPolicy === 'RESUME_AT_DEADLINE' || item.ordinal === rule.max;
  const endAt = hardEnd && item.dueAt && (!item.suspendUntil || item.suspendUntil > item.dueAt)
    ? item.dueAt : item.suspendUntil;
  return [{ startAt: item.suspendFrom, endAt }];
}

const recipientScope = (userId) => ({
  recipientId: userId, recipientType: 'INTERNAL',
  recipient: { isActive: true, deletedAt: null },
  sentAt: { not: null },
  status: { in: ['SENT', 'WAITING_RESPONSE', 'RESPONSE_RECORDED', 'CLOSED_MET', 'CLOSED_UNMET'] },
  task: { deletedAt: null },
});
const actionableRecipient = (userId) => ({
  ...recipientScope(userId),
  status: { in: ['SENT', 'WAITING_RESPONSE'] },
  cycle: { closedAt: null, status: 'IN_PROGRESS', currentForTask: { is: { deletedAt: null } } },
});
const sharedEvents = ['DRAFTED', 'SEND', 'RESPOND'];
const inboxSelect = {
  id: true, taskId: true, ordinal: true, status: true, sentAt: true, days: true, unit: true, dueAt: true,
  task: { select: { team: { select: { name: true } } } },
  cycle: { select: { version: true, status: true, closedAt: true, currentForTask: { select: { id: true } } } },
  events: { where: { kind: { in: sharedEvents } }, orderBy: { createdAt: 'asc' }, select: {
    kind: true, details: true, officialReference: true, actor: person,
    attachments: { where: { attachment: { deletedAt: null } }, select: {
      attachment: { select: { id: true, originalName: true, mimeType: true } },
    } },
  } },
};

function presentReceived({ task, cycle, events, ...record }) {
  const sent = events.find(({ kind }) => kind === 'SEND');
  const draft = events.find(({ kind }) => kind === 'DRAFTED');
  const open = cycle.currentForTask && !cycle.closedAt && cycle.status === 'IN_PROGRESS';
  return {
    ...record, version: cycle.version, team: task.team.name, sender: sent?.actor?.name ?? null,
    description: sent?.details ?? null, draftDescription: draft?.details ?? null,
    officialReference: sent?.officialReference ?? null,
    attachments: events.flatMap((entry) => entry.attachments.map(({ attachment }) => attachment)),
    canReceive: Boolean(open && record.status === 'SENT'),
    canRespond: Boolean(open && ['SENT','WAITING_RESPONSE'].includes(record.status)),
  };
}

export function createDiligenceRouter({ prisma, config, taskFiles, receiveTaskFile }) {
  const router = Router();
  const auth = authenticate({ prisma, config });
  const attachments = createAttachmentService({ prisma, taskFiles });

  router.get('/diligences/inbox', auth, asyncHandler(async (req, res) => {
    const actor = req.auth;
    const items = await available(prisma) ? await prisma.taskDiligence.findMany({
      where: actionableRecipient(actor.userId),
      orderBy: [{ dueAt: 'asc' }, { id: 'asc' }], take: 50, select: inboxSelect,
    }) : [];
    res.set('Cache-Control', 'private, no-store').json({ data: { items: items.map(presentReceived) } });
  }));

  const receivedParams = z.object({ id: uuid });
  router.get('/diligences/inbox/:id', auth, validate(z.object({ params: receivedParams })), asyncHandler(async (req, res) => {
    const item = await available(prisma) && await prisma.taskDiligence.findFirst({
      where: { id: req.validated.params.id, ...recipientScope(req.auth.userId) }, select: inboxSelect,
    });
    if (!item) throw missing();
    res.set('Cache-Control', 'private, no-store').json({ data: presentReceived(item) });
  }));
  router.get('/diligences/inbox/:id/attachments/:attachmentId', auth, validate(z.object({
    params: receivedParams.extend({ attachmentId: uuid }),
  })), asyncHandler(async (req, res) => {
    const { id, attachmentId } = req.validated.params;
    const link = await available(prisma) && await prisma.taskDiligenceAttachment.findFirst({
      where: { attachmentId, attachment: { deletedAt: null },
        event: { kind: { in: sharedEvents }, diligence: { id, ...recipientScope(req.auth.userId) } } },
      include: { attachment: true },
    });
    if (!link) throw missing();
    const { attachment } = link;
    const file = await taskFiles.openPublished(attachment);
    res.type(attachment.mimeType).set({
      'Content-Disposition': 'attachment; filename="' + encodeURIComponent(attachment.originalName) + '"',
      'Content-Length': String(attachment.sizeBytes), 'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    });
    await pipeline(file.createReadStream({ start: 0 }), res);
  }));

  if (receiveTaskFile) router.post('/diligences/inbox/:id/staged', auth, validate(z.object({ params: receivedParams })),
    asyncHandler(async (req, _res, next) => {
      const item = await available(prisma) && await prisma.taskDiligence.findFirst({
        where: { id: req.validated.params.id, ...actionableRecipient(req.auth.userId) }, select: { id: true },
      });
      if (!item) throw missing();
      next();
    }), receiveTaskFile({ field: 'attachment', maxBytes: config.attachmentTechnicalMaxBytes, fields: 0,
      inspector: inspectAttachment, stageAttachment: true,
    }, (_req, res, upload) => res.status(201).json({ data: { id: upload.id } })));

  router.get('/diligences/overview', auth, validate(z.object({
    query: z.object({
      page: z.coerce.number().int().min(1).default(1),
      status: z.enum(['DRAFT', 'SENT', 'WAITING_RESPONSE', 'RESPONSE_RECORDED', 'CLOSED_MET', 'CLOSED_UNMET', 'CANCELLED']).optional(),
      filter: z.enum(['overdue', 'pendingClose', 'suspended']).optional(),
    }),
  })), asyncHandler(async (req, res) => {
    const actor = req.auth;
    if (!['ADMIN_MASTER', 'SECRETARY', 'MANAGER'].includes(actor.roleCode)) throw denied();
    if (!await available(prisma)) return res.json({ data: { available: false, items: [], total: 0 } });
    const { page, status, filter } = req.validated.query;
    const now = new Date();
    const filters = {
      overdue: { status: { in: ['SENT', 'WAITING_RESPONSE'] }, dueAt: { lt: now } },
      pendingClose: { OR: [{ status: 'RESPONSE_RECORDED' }, { status: { in: ['SENT', 'WAITING_RESPONSE'] }, dueAt: { lt: now } }] },
      suspended: { suspendFrom: { not: null }, suspendUntil: null },
    };
    const where = {
      task: { deletedAt: null, ...scopeWhere(actor) },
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
      select: {
        teamId: true,
        currentCycle: {
          select: {
            id: true, status: true, version: true, openedAt: true, closedAt: true,
            executionDeadlineAt: true,
            ...(prisma.diligenceRuleSet ? { diligenceRuleSetId: true } : {}),
            assignments: { where: { endedAt: null }, select: { userId: true, acceptedAt: true } },
          },
        },
      },
    });
    if (!task) throw missing();
    if (!await available(prisma)) return res.json({ data: { applicable: false, items: [] } });

    const now = new Date();
    const cycle = task.currentCycle;
    const binding = await initialRecord(prisma, taskId);
    const resolvedRule = await resolveRuleForCycle(prisma, { cycle, binding, now });
    if (!resolvedRule) return res.json({ data: { applicable: false, items: [] } });

    const inProgress = Boolean(cycle && !cycle.closedAt && cycle.status === 'IN_PROGRESS');
    const isAssigned = Boolean(cycle?.assignments.some(({ userId }) => userId === actor.userId));
    const canOpenAsAdmin = inProgress && actor.roleCode === 'ADMIN_MASTER' &&
      canAdminOpenDiligence(config, actor.userId);
    const canWork = inProgress && actor.roleCode !== 'ADMIN_MASTER' && (managerial(actor) || isAssigned);

    const all = await prisma.taskDiligence.findMany({
      where: { taskId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: { events: { orderBy: { createdAt: 'asc' }, include: {
        actor: person, attachments: { select: { attachment: { select: { id: true, originalName: true, deletedAt: true } } } },
      } } },
    });

    const recipients = (canWork || canOpenAsAdmin) ? await prisma.user.findMany({
      where: { isActive: true, deletedAt: null },
      ...person, orderBy: { name: 'asc' },
    }) : [];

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

    const validFrom = binding ? binding.analysisStartAt : (cycle?.assignments[0]?.acceptedAt ?? cycle?.openedAt ?? null);
    let balance = null;
    if (binding && validFrom) {
      balance = administrativeBalance({
        start: validFrom, observedAt: now, days: binding.ruleVersion.analysisDays,
        version: binding.calendarVersion, unit: binding.ruleVersion.unit,
        suspensions: [...all.flatMap((item) => suspension(item, resolvedRule)), ...extraSuspensions],
      });
    } else if (cycle) {
      const cycleSuspensions = [
        ...all.filter((item) => item.cycleId === cycle.id).flatMap((item) => suspension(item, resolvedRule)),
        ...extraSuspensions,
      ];
      const suspended = cycleSuspensions.some(({ startAt, endAt }) => startAt <= now && (!endAt || now < endAt));
      const remainingMs = cycle.executionDeadlineAt ? Math.max(0, cycle.executionDeadlineAt.getTime() - now.getTime()) : null;
      balance = {
        suspended,
        remaining: remainingMs !== null ? Math.ceil(remainingMs / 86_400_000) : null,
        projectedDeadline: suspended ? null : (cycle.executionDeadlineAt ?? null),
      };
    }

    const validity = binding?.validityEndsAt && binding?.ruleVersion?.validityLeadDays ? administrativeValidity({
      endsAt: binding.validityEndsAt, leadDays: binding.ruleVersion.validityLeadDays, noticeDays: binding.ruleVersion.noticeBeforeDays,
      version: binding.calendarVersion, observedAt: now,
    }) : null;

    const cycleDiligences = all.filter((item) => item.cycleId === cycle?.id);
    const usedInCycle = cycleDiligences.filter((item) => item.ordinal !== null).length;
    const hasOpen = cycleDiligences.some((item) => openStatuses.includes(item.status));
    const nextOrdinal = usedInCycle + 1;
    const nextStep = resolvedRule.steps.find((s) => s.position === nextOrdinal) ?? null;

    res.json({ data: {
      applicable: true,
      version: cycle?.version,
      canWork,
      canManage: canWork && managerial(actor),
      recipients,
      canSend: canOpenAsAdmin,
      canDraft: (canWork || canOpenAsAdmin) && Boolean(validFrom) && !hasOpen && usedInCycle < resolvedRule.max,
      max: resolvedRule.max,
      used: usedInCycle,
      ruleSet: {
        id: resolvedRule.ruleSet?.id ?? null,
        name: resolvedRule.ruleSet?.name ?? resolvedRule.ruleVersion?.reference ?? 'Regra de diligência',
        version: resolvedRule.ruleSet?.version ?? resolvedRule.ruleVersion?.revision ?? 1,
        suspendOnDispatch: resolvedRule.suspendOnDispatch,
        timeoutPolicy: resolvedRule.timeoutPolicy,
        nextStep: nextStep ? { position: nextStep.position, days: nextStep.days, unit: nextStep.unit } : null,
        lockedToCycle: Boolean(cycle?.diligenceRuleSetId || binding),
      },
      availableRuleSets: resolvedRule.availableRuleSets,
      originalDeadlineAt: binding ? binding.originalDeadlineAt : (cycle?.executionDeadlineAt ?? null),
      validityEndsAt: binding?.validityEndsAt ?? null,
      validity,
      balance,
      items: all.map(({ recipientEmail: _email, ...item }) => ({ ...item,
        overdue: ['SENT', 'WAITING_RESPONSE'].includes(item.status) && item.dueAt < now,
        canRecordReceipt: item.recipientType === 'EXTERNAL' ? canWork : item.recipientId === actor.userId,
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
          const recipientEvent = !creating && ['RECEIVE', 'RESPOND'].includes(body.kind) &&
            !body.occurredAt && !(body.kind === 'RECEIVE' && body.stagedIds.length);
          if (!visible && (!recipientEvent || !await available(tx) || !await tx.taskDiligence.findFirst({
            where: { id: params.id, taskId: params.taskId, ...actionableRecipient(actor.userId) }, select: { id: true },
          }))) throw missing();
          const { task, parentCycle } = await lockTaskPointer(tx, params.taskId);
          const cycle = await tx.taskCycle.findUniqueOrThrow({
            where: { id: task.currentCycleId },
            include: { assignments: { where: { endedAt: null }, select: { userId: true } } },
          });
          if (cycle.closedAt || parentCycle?.closedAt || cycle.status !== 'IN_PROGRESS') throw accessConflict('O ciclo precisa estar em andamento.');
          requireExpectedVersion(cycle, body.expectedVersion);
          if (!await available(tx)) throw new AppError(503, 'DILIGENCE_UNAVAILABLE', 'Diligências aguardam migração.');

          const now = new Date();
          const binding = await initialRecord(tx, task.id);
          if (binding && !binding.analysisStartAt) throw accessConflict('A tarefa ainda não tem prazo administrativo iniciado.');

          const kind = creating ? (body.sendImmediately ? 'SEND' : 'DRAFTED') : body.kind;
          const admin = actor.roleCode === 'ADMIN_MASTER';
          const adminOpening = admin && canAdminOpenDiligence(config, actor.userId) &&
            (creating || kind === 'SEND');
          const actingAsRecipient = recipientEvent && await tx.taskDiligence.findFirst({
            where: { id: params.id, taskId: task.id, cycleId: cycle.id, ...recipientScope(actor.userId) },
            select: { id: true },
          });
          const taskManager = visible && managerial(actor);
          const taskAssignee = visible && !admin && cycle.assignments.some(({ userId }) => userId === actor.userId);
          if (!adminOpening && !taskManager && !taskAssignee && !actingAsRecipient) throw visible ? denied() : missing();
          if (['SEND', 'CANCEL', 'CLOSE_MET', 'CLOSE_UNMET'].includes(kind) && !adminOpening && !taskManager) throw denied();

          const when = body.occurredAt ? new Date(body.occurredAt) : now;
          const lowerBound = binding?.analysisStartAt ?? cycle.openedAt;
          if (when > now || when < cycle.openedAt || when < lowerBound) throw accessConflict('Data oficial fora do ciclo.');
          if (body.occurredAt && !managerial(actor)) throw denied();

          const resolvedRule = await resolveRuleForCycle(tx, {
            cycle, binding, now, requestedRuleSetId: creating ? body.ruleSetId : undefined,
          });
          if (!resolvedRule) throw accessConflict('Nenhuma regra de diligência configurada.');

          const existing = await tx.taskDiligence.findMany({ where: { taskId: task.id, cycleId: cycle.id } });
          const consumed = existing.filter((item) => item.ordinal !== null).length;
          let record;
          if (creating) {
            const step = nextDiligenceStep(resolvedRule.steps, consumed, existing.some((item) => openStatuses.includes(item.status)));
            if (body.recipientId) {
              const recipient = await tx.user.findFirst({ where: {
                id: body.recipientId, isActive: true, deletedAt: null,
              } });
              if (!recipient) throw denied();
            }
            if (resolvedRule.source === 'ruleSet' && !cycle.diligenceRuleSetId && resolvedRule.ruleSet) {
              await tx.taskCycle.update({
                where: { id: cycle.id },
                data: { diligenceRuleSetId: resolvedRule.ruleSet.id },
              });
            }
            let dispatchFields = { status: 'DRAFT' };
            if (body.sendImmediately) {
              const calVersion = binding?.calendarVersion ?? await resolveTeamCalendar(tx, task.teamId);
              dispatchFields = {
                status: 'SENT',
                sentAt: when,
                dueAt: addAdministrativeDays({ start: when, days: step.days, version: calVersion, unit: step.unit }),
                ordinal: step.position,
                suspendFrom: resolvedRule.suspendOnDispatch ? when : null,
              };
            }
            record = await tx.taskDiligence.create({ data: {
              id: randomUUID(),
              taskId: task.id,
              cycleId: cycle.id,
              ruleVersionId: binding?.ruleVersionId ?? null,
              ...(resolvedRule.ruleSet ? { diligenceRuleSetId: resolvedRule.ruleSet.id } : {}),
              createdById: actor.userId,
              recipientType: body.recipientType,
              recipientId: body.recipientId,
              recipientName: body.recipientName,
              recipientEmail: body.recipientEmail,
              ...dispatchFields,
              days: step.days,
              unit: step.unit,
            } });
          } else {
            const current = existing.find((item) => item.id === params.id && item.cycleId === cycle.id);
            if (!current) throw missing();
            if (['RECEIVE', 'RESPOND'].includes(kind) && current.recipientType === 'INTERNAL' &&
              !actingAsRecipient) throw denied();
            if ((current.sentAt && when < current.sentAt) ||
              (current.receivedAt && when < current.receivedAt) ||
              (current.responseAt && when < current.responseAt)) throw accessConflict('A data conflita com eventos anteriores.');
            const status = nextDiligenceState(current.status, kind, { dueAt: current.dueAt, now: when });
            if (kind === 'RESPOND' && !body.officialReference) throw accessConflict('Informe a referência oficial.');
            const change = { status };
            if (kind === 'SEND') {
              if (current.recipientType === 'INTERNAL' && !await tx.user.findFirst({
                where: { id: current.recipientId, isActive: true, deletedAt: null }, select: { id: true },
              })) throw denied();
              const step = nextDiligenceStep(resolvedRule.steps, consumed, existing.some((item) =>
                item.id !== current.id && openStatuses.includes(item.status)));
              const calVersion = binding?.calendarVersion ?? await resolveTeamCalendar(tx, task.teamId);
              Object.assign(change, {
                sentAt: when,
                dueAt: addAdministrativeDays({ start: when, days: step.days, version: calVersion, unit: step.unit }),
                ordinal: step.position,
                days: step.days,
                unit: step.unit,
                suspendFrom: resolvedRule.suspendOnDispatch ? when : null,
              });
            }
            if (kind === 'RECEIVE') change.receivedAt = when;
            if (kind === 'RESPOND') change.responseAt = when;
            if (current.suspendFrom && !current.suspendUntil && ['RESPOND', 'CANCEL', 'CLOSE_MET', 'CLOSE_UNMET'].includes(kind)) {
              change.suspendUntil = when;
              const deadline = activeDeadlineAt(cycle);
              if (!binding && deadline) {
                const leaves = await tx.taskAdministrativeLeave?.findMany({
                  where: { taskId: task.id, cycleId: cycle.id },
                  select: { startAt: true, returnedAt: true },
                }) ?? [];
                const returns = await tx.taskRequest?.findMany({
                  where: { cycleId: cycle.id, type: 'RETURN', status: 'APPROVED' },
                  select: { pauseIntervals: { select: { startedAt: true, endedAt: true } } },
                }) ?? [];
                const otherSuspensions = [
                  ...existing.filter((d) => d.id !== current.id && d.suspendFrom).map((d) => ({ startAt: d.suspendFrom, endAt: d.suspendUntil })),
                  ...leaves.map((l) => ({ startAt: l.startAt, endAt: l.returnedAt })),
                  ...returns.flatMap((r) => r.pauseIntervals.map((p) => ({ startAt: p.startedAt, endAt: p.endedAt }))),
                ];
                const netMs = netSuspensionMilliseconds(current.suspendFrom, when, otherSuspensions);
                if (netMs > 0) {
                  const newDeadline = new Date(deadline.getTime() + netMs);
                  await tx.taskCycle.update({
                    where: { id: cycle.id },
                    data: cycle.deadlinePolicy === 'LEGACY_CALENDAR'
                      ? { deadlineAt: newDeadline, ...(cycle.executionDeadlineAt && { executionDeadlineAt: newDeadline }) }
                      : { executionDeadlineAt: newDeadline },
                  });
                  await tx.deadlineChange.create({
                    data: {
                      id: randomUUID(),
                      cycleId: cycle.id,
                      oldDeadlineAt: deadline,
                      newDeadlineAt: newDeadline,
                      kind: 'ADMINISTRATIVE',
                      reason: `Suspensão de prazo durante diligência ${current.ordinal ?? ''}`.trim(),
                      changedById: actor.userId,
                    },
                  });
                }
              }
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
            payloadJson: { taskId: task.id, diligenceId: record.id, cycleId: cycle.id,
              ...(kind === 'SEND' && record.recipientType === 'INTERNAL' && { recipientInbox: true }) },
          } });
          if (kind === 'SEND' && record.recipientType === 'INTERNAL') await tx.outboxEvent.create({ data: {
            id: randomUUID(), eventType: 'DILIGENCE_INBOX_SENT', dedupeKey: 'diligence:recipient:' + eventId,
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
