import { featureFlags } from '../../config/features.js';
import {
  clearRefreshCookieOptions,
  refreshCookieName,
  refreshCookieOptions,
} from '../../shared/security/cookies.js';
import { presentUser } from '../users/user.presenter.js';

const sendSession = (response, session, config) => {
  response.set('Cache-Control', 'no-store');
  response.cookie(
    refreshCookieName(config),
    session.refreshToken,
    refreshCookieOptions(config, session.timing.absoluteExpiresAt),
  );
  response.status(200).json({
    data: {
      accessToken: session.accessToken,
      expiresIn: session.expiresIn,
      timing: session.timing,
      user: session.user,
      features: featureFlags(config, session.user?.id),
    },
  });
};

export const createAuthController = ({ service, config }) => ({
  login: async (request, response) => {
    sendSession(response, await service.login(request.validated.body), config);
  },

  refresh: async (request, response) => {
    sendSession(
      response,
      await service.refresh(request.cookies[refreshCookieName(config)], request.get('x-seaf-session')),
      config,
    );
  },

  logout: async (request, response) => {
    const cleared = await service.logout(request.cookies[refreshCookieName(config)], request.get('x-seaf-session'));
    if (cleared !== false) response.clearCookie(refreshCookieName(config), clearRefreshCookieOptions(config));
    response.status(204).send();
  },

  activity: async (request, response) => {
    const timing = await service.registerActivity(request.auth);
    response.set('Cache-Control', 'no-store').json({ data: { timing } });
  },

  me: async (request, response) => {
    response.status(200).json({ data: { user: presentUser(request.auth.user), features: featureFlags(config, request.auth.userId) } });
  },

  forgotPassword: async (request, response) => {
    const started = Date.now();
    try { await service.requestPasswordReset(request.validated.body.email); }
    finally { await new Promise((resolve) => setTimeout(resolve, Math.max(0, 200 - (Date.now() - started)))); }
    response.status(202).json({
      data: {
        message: 'Se a conta tiver um canal de recuperação verificado, as instruções serão enviadas.',
      },
    });
  },

  resetPassword: async (request, response) => {
    await service.resetPassword(request.validated.body);
    response.status(204).send();
  },
});
