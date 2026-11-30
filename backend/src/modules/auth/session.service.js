import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { generateOpaqueToken, hashOpaqueToken, signAccessToken } from '../../shared/security/tokens.js';
import { presentUser } from '../users/user.presenter.js';
import { absoluteSeconds, endedSession, sessionTiming } from './session-policy.js';

export async function lockSessionUser(tx, userId) {
  // Keep the user lock ahead of session locks in login, refresh and access changes.
  await tx.$queryRaw(Prisma.sql`SELECT id FROM users WHERE id=${userId} FOR UPDATE`);
}

export async function revokeUserSessions(tx, userId) {
  const { count } = await tx.userSession.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return count;
}

export async function issueSession(tx, user, config) {
  const refreshToken = generateOpaqueToken();
  const now = Date.now();
  const session = {
    id: randomUUID(), userId: user.id, refreshTokenHash: hashOpaqueToken(refreshToken),
    expiresAt: new Date(now + absoluteSeconds(config) * 1000), lastActivityAt: new Date(now),
  };
  await tx.userSession.create({ data: session });
  return sessionCredentials(session, user, refreshToken, config);
}

export async function sessionCredentials(session, user, refreshToken, config) {
  const timing = sessionTiming(session, config, user.role.code);
  const issuedAt = Math.floor(timing.serverTime / 1000);
  const expiresAt = Math.min(
    issuedAt + Math.min(config.accessTokenTtlSeconds ?? 900, 900),
    Math.floor(timing.absoluteExpiresAt / 1000),
  );
  if (expiresAt <= issuedAt) throw endedSession('SESSION_ABSOLUTE_EXPIRED');
  const accessToken = await signAccessToken({
    userId: user.id, sessionId: session.id, roleCode: user.role.code, issuedAt, expiresAt,
  }, config);
  sessionTiming(session, config, user.role.code);
  return { accessToken, expiresIn: expiresAt - issuedAt, refreshToken, user: presentUser(user), timing };
}
export const authAudit = (tx, userId, action, entityId = userId) => tx.auditEvent.create({ data: { id: randomUUID(), actorId: userId, entityType: 'Authentication', entityId, action, correlationId: randomUUID() } });
