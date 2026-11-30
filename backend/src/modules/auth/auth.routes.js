import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';

import { authenticate } from '../../middlewares/authenticate.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../shared/http/async-handler.js';
import { createAuthController } from './auth.controller.js';
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
} from './auth.schemas.js';
import { createAuthService } from './auth.service.js';

export const createAuthRouter = ({ prisma, config, passwordResetNotifier }) => {
  const router = Router();
  const service = createAuthService({ prisma, config, passwordResetNotifier });
  const controller = createAuthController({ service, config });
  const rateLimitMessage = {
    error: {
      code: 'TOO_MANY_LOGIN_ATTEMPTS',
      message: 'Muitas tentativas. Aguarde antes de tentar novamente.',
    },
  };

  const loginLimiter = rateLimit({
    windowMs: config.loginWindowMinutes * 60_000,
    limit: config.loginMaxAttempts,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: rateLimitMessage,
  });

  const accountLimiter = rateLimit({
    windowMs: config.loginWindowMinutes * 60_000,
    limit: config.loginMaxAttempts,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (request) => {
      const email = typeof request.body?.email === 'string'
        ? request.body.email.trim().toLowerCase()
        : '';
      return email ? `acct:${email}` : `ip:${ipKeyGenerator(request.ip)}`;
    },
    message: rateLimitMessage,
  });

  router.post('/login', loginLimiter, accountLimiter, validate(loginSchema), asyncHandler(controller.login));
  router.post('/refresh', asyncHandler(controller.refresh));
  router.post('/logout', asyncHandler(controller.logout));
  router.post('/activity', authenticate({ prisma, config }), asyncHandler(controller.activity));
  router.get('/me', asyncHandler(authenticate({ prisma, config })), controller.me);
  router.post(
    '/password/forgot',
    loginLimiter,
    accountLimiter,
    validate(forgotPasswordSchema),
    asyncHandler(controller.forgotPassword),
  );
  router.post(
    '/password/reset',
    loginLimiter,
    validate(resetPasswordSchema),
    asyncHandler(controller.resetPassword),
  );

  return router;
};
