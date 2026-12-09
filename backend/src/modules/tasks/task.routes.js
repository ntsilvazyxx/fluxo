import { Router } from 'express';
import { z } from 'zod';
import { canAdminCreateTask } from '../../config/features.js';
import { authenticate } from '../../middlewares/authenticate.js';
import { requireRoles } from '../../middlewares/authorize.js';
import { requireIdempotencyKey } from '../../shared/http/idempotency.js';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../shared/errors/app-error.js';
import { asyncHandler } from '../../shared/http/async-handler.js';
import { createAttachmentService } from '../attachments/attachment.service.js';
import { createTaskController } from './task.controller.js';
import { createTaskService } from './task.service.js';
import { assignTaskSchema, assignmentActionSchema, cancelTaskSchema, completeTaskSchema, createTaskSchema, listTasksSchema, rejectAssignmentSchema, restartTaskSchema, taskCalendarSchema, taskIdSchema, taskLinksWriteSchema, updateTaskSchema } from './task.schemas.js';

const authenticated = (router, prisma, config) => router.use(authenticate({ prisma, config }));
const adminTaskCreation = (config) => (request, _response, next) => {
  if (request.auth?.roleCode === 'ADMIN_MASTER' && !canAdminCreateTask(config, request.auth.userId)) {
    next(new AppError(403, 'ADMIN_TASK_CREATION_DISABLED', 'A criação de tarefas pelo ADMIN MASTER está desabilitada neste ambiente.'));
    return;
  }
  next();
};
export const createTaskRouter = ({ prisma, config, taskFiles }) => {
  const attachmentService=createAttachmentService({prisma,taskFiles});
  const service = createTaskService({ prisma, attachmentService });
  const router=Router(),controller=createTaskController({service});authenticated(router,prisma,config);
  router.get('/',validate(listTasksSchema),asyncHandler(controller.list));
  router.get('/eligible-assignees', requireRoles('ADMIN_MASTER', 'SECRETARY', 'MANAGER'), validate(z.object({ query: z.object({ teamId: z.string().uuid() }) })), asyncHandler(async (req, res) => {
    res.json({ data: { users: await service.eligibleAssignees(req.auth, req.validated.query.teamId) } });
  }));
  router.get('/link-capability', asyncHandler(async (_req, res) => {
    res.json({ data: { available: await service.linkAvailability() } });
  }));
  router.get('/calendar',validate(taskCalendarSchema),asyncHandler(controller.calendar));
  router.post('/',requireRoles('ADMIN_MASTER','SECRETARY','MANAGER'),adminTaskCreation(config),validate(createTaskSchema),asyncHandler(controller.create));
  router.get('/:id',validate(taskIdSchema),asyncHandler(controller.detail));
  router.get('/:id/links', validate(taskIdSchema), asyncHandler(async (req, res) => {
    res.json({ data: await service.listLinks(req.auth, req.validated.params.id) });
  }));
  for (const [method, path] of [['POST', '/:id/links'], ['PATCH', '/:id/links/:linkId'], ['DELETE', '/:id/links/:linkId']]) {
    router[method.toLowerCase()](path, requireRoles('ADMIN_MASTER','SECRETARY','MANAGER'), validate(taskLinksWriteSchema(method)), asyncHandler(async (req, res) => {
      const { id, linkId } = req.validated.params;
      const { status, body, replayed } = await service.writeLink(req, id, linkId, req.validated.body, method, requireIdempotencyKey(req));
      res.status(status).set('idempotency-replayed', String(replayed)).json({ data: { link: body } });
    }));
  }
  router.patch('/:id',requireRoles('ADMIN_MASTER','SECRETARY','MANAGER'),validate(updateTaskSchema),asyncHandler(controller.update));
  router.post('/:id/assignments',requireRoles('ADMIN_MASTER','SECRETARY','MANAGER'),validate(assignTaskSchema),asyncHandler(controller.assign));
  router.post('/:id/complete',validate(completeTaskSchema),asyncHandler(controller.complete));
  router.post('/:id/cancel',requireRoles('ADMIN_MASTER','SECRETARY','MANAGER'),validate(cancelTaskSchema),asyncHandler(controller.cancel));
  router.post('/:id/reopen',requireRoles('ADMIN_MASTER','SECRETARY','MANAGER'),validate(restartTaskSchema),asyncHandler(controller.reopen));
  router.post('/:id/restore',requireRoles('ADMIN_MASTER','SECRETARY','MANAGER'),validate(restartTaskSchema),asyncHandler(controller.restore));
  return router;
};
export const createAssignmentRouter = ({prisma,config})=>{const router=Router(),controller=createTaskController({service:createTaskService({prisma})});authenticated(router,prisma,config);router.post('/:id/accept',validate(assignmentActionSchema),asyncHandler(controller.accept));router.post('/:id/reject',validate(rejectAssignmentSchema),asyncHandler(controller.reject));return router;};
export const createTaskQueryRouters = ({prisma,config})=>{const controller=createTaskController({service:createTaskService({prisma})});const make=(method)=>{const router=Router();authenticated(router,prisma,config);router.get('/',validate(listTasksSchema),asyncHandler(controller[method]));return router;};return {kanban:make('kanban'),history:make('history'),mine:make('mine')};};
