import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/authenticate.js';
import { requireRoles } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../shared/http/async-handler.js';
import { executeIdempotent, requireIdempotencyKey } from '../../shared/http/idempotency.js';
import { AppError } from '../../shared/errors/app-error.js';

const uuid = z.string().uuid();
const name = z.string().trim().min(3).max(160);
const dayUnit = z.enum(['BUSINESS_DAYS', 'CALENDAR_DAYS']);
const days = z.number().int().min(1).max(3660);
const versionInput = z.object({
  actionId: uuid,
  analysisDays: days.nullable(),
  unit: dayUnit,
  startEvent: z.enum(['FORWARDED_TO_ANALYST', 'ANALYST_RECEIVED', 'ANALYST_DISPATCHED']),
  reference: z.string().trim().min(3).max(255),
  justification: z.string().trim().min(5).max(4000),
  pendingDefinition: z.string().trim().min(3).max(4000).nullable(),
  transitionNotes: z.string().trim().max(4000).nullable(),
  suspendOnDispatch: z.boolean(),
  timeoutPolicy: z.enum(['RESUME_AT_DEADLINE', 'RESUME_ON_CLOSE']),
  extensionLimit: z.number().int().min(0).max(30),
  extensionDays: days.nullable(),
  noticeBeforeDays: z.number().int().min(0).max(365),
  validityLeadDays: days.nullable(),
  fictional: z.boolean(),
  steps: z.array(z.object({ days: days.nullable(), unit: dayUnit })).max(30),
}).refine(({ analysisDays, steps, pendingDefinition }) =>
  Boolean(pendingDefinition || (analysisDays !== null && steps.every((step) => step.days !== null))),
{ message: 'Registre a pendência quando houver prazo indefinido.' });

const includes = { steps: { orderBy: { position: 'asc' } } };
const conflict = (message) => new AppError(409, 'PROCESS_CATALOG_CONFLICT', message);
const missing = () => new AppError(404, 'PROCESS_CATALOG_NOT_FOUND', 'Registro do catálogo não encontrado.');
const view = (version) => ({
  ...version,
  createdAt: version.createdAt.toISOString(),
  approvedAt: version.approvedAt?.toISOString() ?? null,
  effectiveFrom: version.effectiveFrom?.toISOString() ?? null,
});

async function available(db) {
  const [{ count }] = await db.$queryRaw`SELECT COUNT(*) AS count FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME IN ('process_categories','process_types','administrative_actions','administrative_rule_versions','administrative_diligence_steps')`;
  return Number(count) === 5;
}

async function lockAction(tx, id) {
  const rows = await tx.$queryRaw`SELECT id FROM administrative_actions WHERE id = ${id} FOR UPDATE`;
  if (!rows.length) throw missing();
}

export function createProcessCatalogRouter({ prisma, config }) {
  const router = Router();
  router.use(authenticate({ prisma, config }));
  router.get('/', requireRoles('SECRETARY','ADMIN_MASTER','MANAGER'), asyncHandler(async (req, res) => {
    const ready = await available(prisma);
    const categories = ready ? await prisma.processCategory.findMany({
      orderBy: { name: 'asc' }, include: { types: { orderBy: { name: 'asc' }, include: {
        actions: { orderBy: { name: 'asc' }, include: { versions: { ...(req.auth.roleCode === 'MANAGER' && { where: { status: 'APPROVED', effectiveFrom: { lte: new Date() } } }), orderBy: { revision: 'desc' }, include: includes } } },
      } } },
    }) : [];
    res.json({ data: { available: ready, categories } });
  }));

  const write = (path, schema, handler, status = 201) => {
    router.post(path, requireRoles('SECRETARY'), validate(schema), asyncHandler(async (req, res) => {
      const key = requireIdempotencyKey(req);
      const { params, body } = req.validated;
      const result = await executeIdempotent(prisma, {
        key, actorId: req.auth.userId, payload: { path, params, body }, status,
        operation: async (tx) => {
          if (!await available(tx)) throw new AppError(503, 'PROCESS_CATALOG_UNAVAILABLE', 'O catálogo aguarda migração.');
          const { entityType, record, previous, reason } = await handler(tx, req, params, body);
          await tx.auditEvent.create({ data: {
            id: randomUUID(), actorId: req.auth.userId, correlationId: req.correlationId, entityType, entityId: record.id,
            action: 'PROCESS_CATALOG_CHANGED', reason, ...(previous && { beforeJson: previous }), afterJson: record,
          } });
          return record;
        },
      });
      res.status(result.status).set('idempotency-replayed', String(result.replayed)).json({ data: result.body });
    }));
  };

  write('/categories', z.object({ body: z.object({ name }) }), async (tx, _req, _p, body) => ({
    entityType: 'ProcessCategory', record: await tx.processCategory.create({ data: { id: randomUUID(), ...body } }),
  }));
  write('/types', z.object({ body: z.object({ categoryId: uuid, name }) }), async (tx, _req, _p, body) => {
    if (!await tx.processCategory.findUnique({ where: { id: body.categoryId } })) throw missing();
    return { entityType: 'ProcessType', record: await tx.processType.create({ data: { id: randomUUID(), ...body } }) };
  });
  write('/actions', z.object({ body: z.object({ processTypeId: uuid, name }) }), async (tx, _req, _p, body) => {
    if (!await tx.processType.findUnique({ where: { id: body.processTypeId } })) throw missing();
    return { entityType: 'AdministrativeAction', record: await tx.administrativeAction.create({ data: { id: randomUUID(), ...body } }) };
  });
  write('/versions', z.object({ body: versionInput }), async (tx, req, _p, body) => {
    const { actionId, steps, ...values } = body;
    await lockAction(tx, actionId);
    const previous = await tx.administrativeRuleVersion.findFirst({
      where: { actionId }, orderBy: { revision: 'desc' }, include: includes,
    });
    const record = await tx.administrativeRuleVersion.create({ data: {
      id: randomUUID(), actionId, authorId: req.auth.userId, revision: (previous?.revision ?? 0) + 1, status: 'DRAFT', ...values,
      steps: { create: steps.map((step, index) => ({ id: randomUUID(), position: index + 1, ...step })) },
    }, include: includes });
    return { entityType: 'AdministrativeRuleVersion', record: view(record), previous: previous && view(previous), reason: values.justification };
  });

  write('/versions/:id/transition', z.object({
    params: z.object({ id: uuid }),
    body: z.object({
      action: z.enum(['SUBMIT', 'APPROVE_FICTIONAL', 'APPROVE_NORMATIVE', 'INACTIVATE']),
      reason: z.string().trim().min(5).max(4000),
      effectiveFrom: z.iso.datetime().optional(),
      normativeAuthorization: z.string().trim().min(3).max(255).optional(),
    }),
  }), async (tx, req, { id }, input) => {
    const first = await tx.administrativeRuleVersion.findUnique({ where: { id }, select: { actionId: true } });
    if (!first) throw missing();
    await lockAction(tx, first.actionId);
    const current = await tx.administrativeRuleVersion.findUniqueOrThrow({ where: { id }, include: includes });
    const conditions = {
      SUBMIT: current.status === 'DRAFT',
      APPROVE_FICTIONAL: current.status === 'PENDING' && current.fictional && process.env.FLUXO_ENV === 'HML',
      APPROVE_NORMATIVE: current.status === 'PENDING' && !current.fictional && process.env.FLUXO_ENV === 'HML',
      INACTIVATE: ['DRAFT', 'PENDING'].includes(current.status),
    };
    if (!conditions[input.action]) throw conflict('A transição não está autorizada neste estado.');
    let changes = { status: input.action === 'SUBMIT' ? 'PENDING' : 'INACTIVE' };
    if (input.action === 'APPROVE_FICTIONAL') {
      const effectiveFrom = input.effectiveFrom ? new Date(input.effectiveFrom) : null;
      if (!effectiveFrom || effectiveFrom <= new Date() || current.pendingDefinition || !current.analysisDays ||
        current.steps.some((step) => !step.days)) throw conflict('A versão precisa de vigência futura e prazos definidos.');
      const latest = await tx.administrativeRuleVersion.findFirst({
        where: { actionId: current.actionId, status: 'APPROVED', fictional: true },
        orderBy: { effectiveFrom: 'desc' },
      });
      if (latest?.effectiveFrom >= effectiveFrom) throw conflict('A vigência precisa ser posterior às versões publicadas.');
      changes = { status: 'APPROVED', effectiveFrom, approvedAt: new Date(), approvedById: req.auth.userId };
    }
    if (input.action === 'APPROVE_NORMATIVE') {
      if (!input.normativeAuthorization || !input.effectiveFrom) {
        throw conflict('A publicação normativa exige autorização formal e vigência futura.');
      }
      const effectiveFrom = new Date(input.effectiveFrom);
      if (effectiveFrom <= new Date() || current.pendingDefinition || !current.analysisDays ||
        current.steps.some((step) => !step.days)) {
        throw conflict('A versão normativa precisa de vigência futura e prazos definidos.');
      }
      const latest = await tx.administrativeRuleVersion.findFirst({
        where: { actionId: current.actionId, status: 'APPROVED', effectiveFrom: { lte: effectiveFrom } },
        orderBy: { effectiveFrom: 'desc' },
      });
      if (latest?.effectiveFrom >= effectiveFrom) {
        throw conflict('A vigência normativa precisa ser posterior às versões publicadas.');
      }
      changes = {
        status: 'APPROVED',
        effectiveFrom,
        approvedAt: new Date(),
        approvedById: req.auth.userId,
        transitionNotes: [current.transitionNotes, `Autorização normativa: ${input.normativeAuthorization}`].filter(Boolean).join('\n'),
      };
    }
    const record = await tx.administrativeRuleVersion.update({ where: { id }, data: changes, include: includes });
    return { entityType: 'AdministrativeRuleVersion', record: view(record), previous: view(current), reason: input.reason };
  }, 200);
  return router;
}
