import { AppError } from '../../shared/errors/app-error.js';

export const idleSeconds = (config, roleCode) => ['ADMIN_MASTER', 'SECRETARY'].includes(roleCode)
  ? config.sessionPrivilegedIdleSeconds ?? 900
  : config.sessionIdleSeconds ?? 1800;
export const activityIntervalSeconds = (config) => config.sessionActivityIntervalSeconds ?? 15;
export const absoluteSeconds = (config) => config.sessionAbsoluteSeconds ?? 28_800;

export function sessionEndReason(session, config, roleCode, now = Date.now()) {
  if (!session || session.revokedAt || session.lastActivityAt == null) return 'SESSION_ENDED';
  const maximum = new Date(session.expiresAt).getTime();
  const activity = new Date(session.lastActivityAt).getTime();
  if (![maximum, activity, now].every(Number.isFinite)) return 'SESSION_ENDED';
  if (maximum <= now) return 'SESSION_ABSOLUTE_EXPIRED';
  if (activity + idleSeconds(config, roleCode) * 1000 <= now) {
    return 'SESSION_IDLE_EXPIRED';
  }
  return null;
}

export const endedSession = (code = 'SESSION_ENDED') =>
  new AppError(401, code, 'Sua sessão terminou. Entre novamente.');

export function sessionTiming(session, config, roleCode, now = Date.now()) {
  const reason = sessionEndReason(session, config, roleCode, now);
  if (reason) throw endedSession(reason);
  return {
    id: session.id,
    serverTime: now,
    idleExpiresAt: new Date(session.lastActivityAt).getTime() + idleSeconds(config, roleCode) * 1000,
    absoluteExpiresAt: new Date(session.expiresAt).getTime(),
    activityIntervalSeconds: activityIntervalSeconds(config),
    warningSeconds: config.sessionWarningSeconds ?? 120,
  };
}
