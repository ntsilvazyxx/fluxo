import { createDiligenceRouter } from '../modules/diligences/diligence.routes.js';
import { createProcessCatalogRouter } from '../modules/process-catalog/catalog.routes.js';
import { createDeliberationRouter } from '../modules/deliberations/deliberation.routes.js';
import { Router } from 'express';

import { healthRouter } from '../modules/health/health.routes.js';
import { createAuthRouter } from '../modules/auth/auth.routes.js';
import { createTeamRouter } from '../modules/teams/team.routes.js';
import { createUserRouter } from '../modules/users/user.routes.js';
import { createAssignmentRouter, createTaskQueryRouters, createTaskRouter } from '../modules/tasks/task.routes.js';
import { createCalendarRouter } from '../modules/calendars/calendar.routes.js';
import { createRequestRouter, createTaskRequestRouter } from '../modules/requests/request.routes.js';
import { createSubtaskRouter } from '../modules/subtasks/subtask.routes.js';
import { createImageRouter, createTaskImageRouter } from '../modules/images/image.routes.js';
import { createAttachmentRouter } from '../modules/attachments/attachment.routes.js';
import { createNotificationRouter } from '../modules/notifications/notification.routes.js';
import { createDashboardRouter, createReportRouter } from '../modules/dashboard/dashboard.routes.js';
import { createPreferenceRouter } from '../modules/preferences/preference.routes.js';
import { createTaskCommentRouter } from '../modules/comments/comment.routes.js';
import { createTaskChatRouter } from '../modules/chat/chat.routes.js';
import { createAdministrativeLeaveRouter } from '../modules/deadline/leave.routes.js';
import { createAdministrativeManifestationRouter } from '../modules/deadline/manifestation.routes.js';

export const createApiRouter = (dependencies) => {
  const apiRouter = Router();

apiRouter.get('/', (_request, response) => {
  response.status(200).json({
    data: {
      name: 'SEAF — API de Gestão de Tarefas',
      version: 'v1',
    },
  });
});

apiRouter.use('/health', healthRouter);
  const databaseUnavailable = (response) => response.status(503).json({
    error: { code: 'DATABASE_UNAVAILABLE', message: 'Banco indisponível.' },
  });
  apiRouter.get('/health/ready', async (_request, response) => {
    response.set('Cache-Control', 'no-store');
    if (!await dependencies.databaseReady?.()) return databaseUnavailable(response);
    return response.status(200).json({ data: { status: 'ready' } });
  });
  if (dependencies.databaseReady) {
    apiRouter.use(async (_request, response, next) => {
      if (!await dependencies.databaseReady()) {
        response.set('Cache-Control', 'private, no-store');
        return databaseUnavailable(response);
      }
      return next();
    });
  }
  apiRouter.use('/tasks', createDeliberationRouter(dependencies));
  apiRouter.use('/tasks', createDiligenceRouter(dependencies));
    apiRouter.use('/tasks', createAdministrativeLeaveRouter(dependencies));
    apiRouter.use('/tasks', createAdministrativeManifestationRouter(dependencies));
  apiRouter.use('/process-catalog', createProcessCatalogRouter(dependencies));
  apiRouter.use('/auth', createAuthRouter(dependencies));
  apiRouter.use('/users', createUserRouter(dependencies));
  apiRouter.use('/teams', createTeamRouter(dependencies));
  apiRouter.use('/tasks', createTaskRouter(dependencies));
  apiRouter.use('/tasks', createTaskCommentRouter(dependencies));
  apiRouter.use('/tasks', createSubtaskRouter(dependencies));
  apiRouter.use('/tasks', createTaskChatRouter(dependencies));
  apiRouter.use('/assignments', createAssignmentRouter(dependencies));
  const taskQueries = createTaskQueryRouters(dependencies);
  apiRouter.use('/kanban', taskQueries.kanban);
  apiRouter.use('/my-tasks', taskQueries.mine);
  apiRouter.use('/task-history', taskQueries.history);
  apiRouter.use('/calendars', createCalendarRouter(dependencies));
  apiRouter.use('/tasks', createTaskRequestRouter(dependencies));
  apiRouter.use('/requests', createRequestRouter(dependencies));
  apiRouter.use('/tasks', createTaskImageRouter(dependencies));
  apiRouter.use('/images', createImageRouter(dependencies));
  apiRouter.use('/task-uploads', createAttachmentRouter(dependencies));
  apiRouter.use('/notifications', createNotificationRouter(dependencies));
  apiRouter.use('/user-preferences', createPreferenceRouter(dependencies));
  apiRouter.use('/dashboard', createDashboardRouter(dependencies));
  apiRouter.use('/reports', createReportRouter(dependencies));
  return apiRouter;
};
