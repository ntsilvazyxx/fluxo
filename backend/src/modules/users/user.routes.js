import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requireRoles } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../shared/http/async-handler.js';
import { clearRefreshCookieOptions, refreshCookieName } from '../../shared/security/cookies.js';
import { createAuthService } from '../auth/auth.service.js';
import { createUserService } from './user.service.js';
import {
  addUserTeamLinkSchema,
  adminRecoverySchema,
  createUserSchema,
  listUsersSchema,
  teamImpactSchema,
  transferUserTeamSchema,
  updateUserSchema,
  userIdSchema,
} from './user.schemas.js';

export const createUserRouter = ({ prisma, config }) => {
  const router = Router(); const service = createUserService({ prisma });
  const authService = createAuthService({ prisma, config });
  router.use(authenticate({ prisma, config }));
  router.get('/', validate(listUsersSchema), asyncHandler(async (req, res) => res.json({ data: { users: await service.list(req.auth, req.validated.query.q) } })));
  router.get('/:id', validate(userIdSchema), asyncHandler(async (req, res) => res.json({ data: { user: await service.get(req.auth, req.validated.params.id) } })));
  router.post('/', requireRoles('ADMIN_MASTER', 'SECRETARY'), validate(createUserSchema), asyncHandler(async (req, res) => res.status(201).json({ data: { user: await service.create(req, req.validated.body) } })));
  router.patch('/:id', requireRoles('ADMIN_MASTER'), validate(updateUserSchema), asyncHandler(async (req, res) => {
    const { id } = req.validated.params;
    const user = await service.update(req, id, req.validated.body);
    const emailChanged = req.validated.body.email !== undefined && user.email !== req.auth.user.emailNormalized;
    if (id === req.auth.userId && (user.role.code !== req.auth.roleCode || emailChanged)) {
      res.clearCookie(refreshCookieName(config), clearRefreshCookieOptions(config));
    }
    res.json({ data: { user } });
  }));
  router.post('/:id/password-reset', requireRoles('ADMIN_MASTER'), validate(adminRecoverySchema), asyncHandler(async (req, res) => {
    const { id: userId } = req.validated.params;
    await authService.requestAdministrativeRecovery({
      userId, actorId: req.auth.userId, correlationId: req.correlationId, reason: req.validated.body.reason,
    });
    if (userId === req.auth.userId) {
      res.clearCookie(refreshCookieName(config), clearRefreshCookieOptions(config));
    }
    res.set('Cache-Control', 'no-store').status(202).json({ data: { status: 'QUEUED' } });
  }));
  router.get('/:id/team-impact', requireRoles('ADMIN_MASTER', 'SECRETARY'), validate(teamImpactSchema), asyncHandler(async (req, res) => {
    const impact = await service.getTeamTransferImpact(req.auth, req.validated.params.id, req.validated.query);
    res.json({ data: impact });
  }));
  router.post('/:id/team-links', requireRoles('ADMIN_MASTER', 'SECRETARY'), validate(addUserTeamLinkSchema), asyncHandler(async (req, res) => {
    const { id } = req.validated.params;
    const result = await service.addTeamLink(req, id, req.validated.body);
    if (id === req.auth.userId) {
      res.clearCookie(refreshCookieName(config), clearRefreshCookieOptions(config));
    }
    res.status(201).json({ data: result });
  }));
  router.post('/:id/team-transfer', requireRoles('ADMIN_MASTER', 'SECRETARY'), validate(transferUserTeamSchema), asyncHandler(async (req, res) => {
    const { id } = req.validated.params;
    const result = await service.transferTeam(req, id, req.validated.body);
    if (id === req.auth.userId) {
      res.clearCookie(refreshCookieName(config), clearRefreshCookieOptions(config));
    }
    res.json({ data: result });
  }));
  return router;
};
