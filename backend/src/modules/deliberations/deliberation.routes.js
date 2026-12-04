import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/authenticate.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../shared/http/async-handler.js';
import { requireIdempotencyKey } from '../../shared/http/idempotency.js';
import { createAttachmentService } from '../attachments/attachment.service.js';
import { createDeliberationService } from './deliberation.service.js';
import { DECISIONS } from './deliberation.policy.js';

const uuid = z.string().uuid();
const task = z.object({ taskId: uuid });
const item = task.extend({ id: uuid });
const text = z.string().trim().min(3).max(10000);
const common = {
  expectedVersion: z.number().int().nonnegative(),
  reason: text,
  stagedIds: z.array(uuid).max(30).default([]),
};
const schemas = {
  request: z.object({ params: task, body: z.object({ ...common, authorityId: uuid, description: text }) }),
  decide: z.object({ params: item, body: z.object({ ...common, decision: z.enum(DECISIONS) }) }),
  resubmit: z.object({ params: item, body: z.object({ ...common, description: text }) }),
};

export function createDeliberationRouter({ prisma, config, taskFiles }) {
  const router = Router();
  const service = createDeliberationService(prisma, createAttachmentService({ prisma, taskFiles }));
  const auth = authenticate({ prisma, config });
  router.get('/deliberations/pending', auth, asyncHandler(async (req, res) => {
    res.json({ data: { items: await service.pending(req.auth) } });
  }));
  router.get('/:taskId/deliberations', auth, validate(z.object({ params: task })), asyncHandler(async (req, res) => {
    res.json({ data: await service.list(req.auth, req.validated.params.taskId) });
  }));
  for (const [kind, path] of [
    ['request', '/:taskId/deliberations'],
    ['decide', '/:taskId/deliberations/:id/decision'],
    ['resubmit', '/:taskId/deliberations/:id/resubmit'],
  ]) {
    router.post(path, auth, validate(schemas[kind]), asyncHandler(async (req, res) => {
      const { params, body } = req.validated;
      const result = await service.write(req, params, body, kind, requireIdempotencyKey(req));
      res.status(result.status).set('idempotency-replayed', String(result.replayed)).json({ data: result.body });
    }));
  }
  return router;
}
