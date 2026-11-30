import { randomUUID } from 'node:crypto';

import { Prisma } from '@prisma/client';

import { runCriticalTransaction } from '../../infrastructure/database/transaction.js';
import { AppError } from '../../shared/errors/app-error.js';
import { hashPassword, verifyPassword } from '../../shared/security/password.js';
import {
  generateOpaqueToken,
  hashOpaqueToken,
} from '../../shared/security/tokens.js';
import { authAudit, issueSession, lockSessionUser, revokeUserSessions, sessionCredentials } from './session.service.js';
import { activityIntervalSeconds, endedSession, idleSeconds, sessionEndReason, sessionTiming } from './session-policy.js';
import { encryptionKey, seal } from '../../shared/security/auth-secrets.js';
import { hasVerifiedRecoveryEmail, invalidateRecoveries, matchesRecoveryChannel } from './recovery-channel.js';

const dummyPasswordHash = hashPassword('Invalid-password-for-timing-only-2026');

const authenticationError = () =>
  new AppError(401, 'INVALID_CREDENTIALS', 'E-mail ou senha inválidos.');

const refreshError = () =>
  new AppError(401, 'INVALID_REFRESH_TOKEN', 'Sua sessão expirou. Entre novamente.');

const invalidRecovery = () => new AppError(400, 'INVALID_RESET_TOKEN', 'Token inválido ou expirado.');

async function issueRecovery(tx, user, config, { queueDelivery = true } = {}) {
  const id = randomUUID();
  const token = generateOpaqueToken();
  const now = new Date();
  const email = user.recoveryEmailVerified;
  await invalidateRecoveries(tx, user.id, now);
  await tx.passwordResetToken.create({
    data: {
      id,
      userId: user.id,
      tokenHash: hashOpaqueToken(token),
      expiresAt: new Date(now.getTime() + config.passwordResetTtlMinutes * 60_000),
      recoveryEmail: email,
      recoveryEmailVerifiedAt: user.recoveryEmailVerifiedAt,
    },
  });
  if (queueDelivery) {
    await tx.outboxEvent.create({
      data: {
        id: randomUUID(),
        eventType: 'PASSWORD_RESET_REQUESTED',
        dedupeKey: `password-reset:${id}`,
        payloadJson: { resetId: id, tokenCiphertext: seal(token, id, config) },
      },
    });
  }
  return { id, email, token };
}

export const createAuthService = ({ prisma, config, passwordResetNotifier }) => ({
  async login({ email, password }) {
    const emailNormalized = email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { emailNormalized },
      include: { role: true },
    });
    const passwordMatches = await verifyPassword(
      user?.passwordHash ?? (await dummyPasswordHash),
      password,
    );

    if (!user || !passwordMatches || !user.isActive || user.deletedAt) {
      throw authenticationError();
    }

    return prisma.$transaction(async (tx) => {
      await lockSessionUser(tx, user.id);
      const current = await tx.user.findFirst({ where: { id: user.id, isActive: true, deletedAt: null }, include: { role: true } });
      if (!current || current.version !== user.version || current.passwordHash !== user.passwordHash) throw authenticationError();
      const session = await issueSession(tx, current, config);
      await authAudit(tx, user.id, 'LOGIN_SUCCEEDED'); return session;
    });
  },

  async refresh(refreshToken, expectedSessionId) {
    if (!refreshToken) {
      throw refreshError();
    }

    const currentHash = hashOpaqueToken(refreshToken);
    const nextRefreshToken = generateOpaqueToken();
    const nextHash = hashOpaqueToken(nextRefreshToken);

    const result = await prisma.$transaction(
      async (transaction) => {
        const pointer = await transaction.userSession.findUnique({
          where: { refreshTokenHash: currentHash },
          select: { userId: true },
        });
        if (!pointer) throw refreshError();
        await lockSessionUser(transaction, pointer.userId);

        const sessions = await transaction.$queryRaw(
          Prisma.sql`SELECT id, userId, expiresAt, revokedAt, lastActivityAt
            FROM user_sessions
            WHERE refreshTokenHash = ${currentHash} AND userId = ${pointer.userId}
            FOR UPDATE`,
        );
        const session = sessions[0];

        if (!session || session.revokedAt) throw refreshError();
        if (expectedSessionId && session.id !== expectedSessionId) throw endedSession();

        const user = await transaction.user.findFirst({
          where: { id: session.userId, isActive: true, deletedAt: null },
          include: { role: true },
        });

        if (!user) throw endedSession();
        const reason = sessionEndReason(session, config, user.role.code);
        if (reason) throw endedSession(reason);

        const rotated = await transaction.userSession.updateMany({
          where: { id: session.id, refreshTokenHash: currentHash, revokedAt: null },
          data: { refreshTokenHash: nextHash },
        });

        if (rotated.count !== 1) {
          throw refreshError();
        }

        return { session, user };
      },
      { isolationLevel: 'ReadCommitted', maxWait: 5_000, timeout: 10_000 },
    );

    return sessionCredentials(result.session, result.user, nextRefreshToken, config);
  },

  async registerActivity({ userId, sessionId, roleCode }) {
    return runCriticalTransaction(prisma, async (tx) => {
      await lockSessionUser(tx, userId);
      const user = await tx.user.findFirst({
        where: { id: userId, isActive: true, deletedAt: null }, include: { role: true },
      });
      if (user?.role.code !== roleCode) throw endedSession();
      // Obtain the session lock before evaluating the database clock in the update.
      const locked = await tx.$queryRaw(Prisma.sql`SELECT id FROM user_sessions WHERE id = ${sessionId} AND userId = ${userId} FOR UPDATE`);
      if (!locked.length) throw endedSession();
      await tx.$executeRaw(Prisma.sql`
        UPDATE user_sessions
        SET lastActivityAt = UTC_TIMESTAMP(3)
        WHERE id = ${sessionId} AND userId = ${userId}
          AND revokedAt IS NULL AND expiresAt > UTC_TIMESTAMP(3)
          AND lastActivityAt > DATE_SUB(UTC_TIMESTAMP(3), INTERVAL ${idleSeconds(config, roleCode)} SECOND)
          AND lastActivityAt <= DATE_SUB(UTC_TIMESTAMP(3), INTERVAL ${activityIntervalSeconds(config)} SECOND)
      `);
      const [session] = await tx.$queryRaw(Prisma.sql`
        SELECT id, expiresAt, lastActivityAt, revokedAt, UTC_TIMESTAMP(3) AS checkedAt
        FROM user_sessions WHERE id = ${sessionId} AND userId = ${userId}
      `);
      if (!session) throw endedSession();
      return sessionTiming(session, config, roleCode, new Date(session.checkedAt).getTime());
    });
  },

  async logout(refreshToken, expectedSessionId) {
    if (!refreshToken) return !expectedSessionId;

    const { count } = await prisma.userSession.updateMany({
      where: {
        refreshTokenHash: hashOpaqueToken(refreshToken), revokedAt: null,
        ...(expectedSessionId && { id: expectedSessionId }),
      },
      data: { revokedAt: new Date() },
    });
    return !expectedSessionId || count > 0;
  },

  async requestPasswordReset(email) {
    if (!passwordResetNotifier) encryptionKey(config);
    const emailNormalized = email.trim().toLowerCase();
    const user = await prisma.user.findFirst({
      where: { emailNormalized, isActive: true, deletedAt: null },
      select: { id: true },
    });
    if (!user) return;
    const recovery = await runCriticalTransaction(prisma, async (tx) => {
      await lockSessionUser(tx, user.id);
      const current = await tx.user.findFirst({ where: { id: user.id, emailNormalized } });
      if (!hasVerifiedRecoveryEmail(current) || current.emailNormalized !== emailNormalized) return;
      const issued = await issueRecovery(tx, current, config, { queueDelivery: !passwordResetNotifier });
      await authAudit(tx, user.id, 'PASSWORD_RESET_REQUESTED', issued.id);
      return issued;
    });
    if (recovery && passwordResetNotifier) await passwordResetNotifier({ email: recovery.email, token: recovery.token });
  },

  async requestAdministrativeRecovery({ userId, actorId, correlationId, reason }) {
    return runCriticalTransaction(prisma, async (tx) => {
      await lockSessionUser(tx, userId);
      const user = await tx.user.findFirst({ where: { id: userId, deletedAt: null } });
      if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'Usuário não encontrado.');
      if (!hasVerifiedRecoveryEmail(user)) {
        throw new AppError(409, 'RECOVERY_CHANNEL_UNAVAILABLE', 'A conta está inativa ou não tem um canal institucional de recuperação verificado.');
      }
      await tx.user.update({ where: { id: userId }, data: { version: { increment: 1 } } });
      const revokedSessions = await revokeUserSessions(tx, userId);
      await issueRecovery(tx, user, config);
      await tx.auditEvent.create({
        data: {
          id: randomUUID(),
          actorId,
          correlationId,
          entityType: 'User',
          entityId: userId,
          action: 'USER_RECOVERY_REQUESTED_BY_ADMIN',
          afterJson: { revokedSessions },
          reason,
        },
      });
    });
  },

  async resetPassword({ token, password }) {
    const tokenHash = hashOpaqueToken(token);
    const passwordHash = await hashPassword(password);
    const pointer = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!pointer) throw invalidRecovery();

    await runCriticalTransaction(prisma,
      async (transaction) => {
        await lockSessionUser(transaction, pointer.userId);
        const user = await transaction.user.findFirst({ where: { id: pointer.userId } });
        const resetToken = await transaction.passwordResetToken.findUnique({ where: { tokenHash } });

        if (
          !resetToken ||
          resetToken.userId !== pointer.userId ||
          resetToken.usedAt ||
          new Date(resetToken.expiresAt) <= new Date() ||
          !matchesRecoveryChannel(user, resetToken)
        ) {
          throw invalidRecovery();
        }

        await transaction.user.update({
          where: { id: resetToken.userId },
          data: { passwordHash, version: { increment: 1 } },
        });
        await invalidateRecoveries(transaction, resetToken.userId, new Date());
        await revokeUserSessions(transaction, resetToken.userId);
        await authAudit(transaction, resetToken.userId, 'PASSWORD_RESET_COMPLETED', resetToken.id);
      },
    );
  },
});
