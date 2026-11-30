import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import request from 'supertest';

import { createApp } from '../../src/app.js';
import { createAuthService } from '../../src/modules/auth/auth.service.js';
import { createUserService } from '../../src/modules/users/user.service.js';
import { hashPassword } from '../../src/shared/security/password.js';
import { REFRESH_COOKIE_NAME } from '../../src/shared/security/cookies.js';
import { hashOpaqueToken, signAccessToken, verifyAccessToken } from '../../src/shared/security/tokens.js';

const actorId = randomUUID();
const targetId = randomUUID();
const teamId = randomUUID();
const password = 'Synthetic-password-47';
const passwordHash = await hashPassword(password);
const config = {
  corsOrigins: ['http://localhost:5173'],
  jwtAccessSecret: 'synthetic-test-only-signing-key-for-user-privileges',
  accessTokenTtlSeconds: 900,
  refreshTokenTtlDays: 1,
  loginWindowMinutes: 15,
  loginMaxAttempts: 30,
  cookieSecure: true,
  mailEnabled: false,
};
const roles = Object.fromEntries(
  ['ADMIN_MASTER', 'SECRETARY', 'MANAGER', 'TECHNICIAN'].map((code) => [code, { id: randomUUID(), code, label: code }]),
);

function account(id, roleCode) {
  return {
    id,
    name: 'Conta fictícia',
    emailNormalized: `${id}@example.test`,
    role: roles[roleCode],
    passwordHash,
    isActive: true,
    deletedAt: null,
    version: 1,
  };
}

function fixture(targetRole = 'TECHNICIAN', actorRole = 'ADMIN_MASTER') {
  const state = {
    users: new Map([[actorId, account(actorId, actorRole)], [targetId, account(targetId, targetRole)]]),
    sessions: new Map(),
    recoveries: [],
    teamLinks: new Map(),
    audits: [],
  };
  let lockQueue = Promise.resolve();
  const hooks = { transactions: 0 };
  const byHash = (data, hash) => [...data.sessions.values()].find((session) => session.refreshTokenHash === hash);
  const prisma = {
    user: {
      findUnique: async ({ where }) => [...state.users.values()].find((user) => user.emailNormalized === where.emailNormalized),
    },
    userSession: {
      findFirst: async ({ where }) => {
        const session = state.sessions.get(where.id);
        if (!session || session.userId !== where.userId || session.revokedAt !== where.revokedAt || session.expiresAt <= where.expiresAt.gt) return null;
        const user = state.users.get(session.userId);
        return user.isActive === where.user.isActive && user.deletedAt === where.user.deletedAt ? { ...session, user } : null;
      },
    },
    $transaction: async (operation) => {
      hooks.transactions += 1;
      let draft;
      let release;
      let lockedUserId;
      const assertUserLock = (userId) => assert.equal(lockedUserId, userId);
      const teamLinks = (endField) => ({
        create: async ({ data }) => {
          assertUserLock(data.userId);
          const link = { ...data, [endField]: null };
          draft.teamLinks.set(link.id, link);
          return link;
        },
        findFirst: async ({ where }) => {
          assertUserLock(where.userId);
          return [...draft.teamLinks.values()].find((link) => link.userId === where.userId && link.teamId === where.teamId && link[endField] === where[endField]);
        },
        update: async ({ where, data }) => {
          const link = draft.teamLinks.get(where.id);
          assertUserLock(link.userId);
          Object.assign(link, data);
          return link;
        },
      });
      const tx = {
        $queryRaw: async ({ strings, values }) => {
          const sql = strings.join('?');
          assert.match(sql, /FOR UPDATE/);
          if (sql.includes('FROM users')) {
            assert.equal(release, undefined);
            const predecessor = lockQueue;
            const next = Promise.withResolvers();
            lockQueue = next.promise;
            release = next.resolve;
            hooks.onLockAttempt?.();
            await predecessor;
            [lockedUserId] = values;
            draft = structuredClone(state);
            return draft.users.has(lockedUserId) ? [{ id: lockedUserId }] : [];
          }
          assert.match(sql, /FROM user_sessions/);
          const [hash, userId] = values;
          assertUserLock(userId);
          const session = byHash(draft, hash);
          return session?.userId === userId ? [session] : [];
        },
        user: {
          findFirst: async ({ where }) => {
            assertUserLock(where.id);
            const user = draft.users.get(where.id);
            if (!user || user.deletedAt !== where.deletedAt || (where.isActive !== undefined && user.isActive !== where.isActive)) return null;
            return user;
          },
          update: async ({ where, data }) => {
            assertUserLock(where.id);
            if (data.emailNormalized && [...draft.users.values()].some(
              (user) => user.id !== where.id && user.emailNormalized === data.emailNormalized,
            )) {
              throw Object.assign(new Error('E-mail duplicado'), { code: 'P2002' });
            }
            const user = draft.users.get(where.id);
            const { roleId, version, ...changes } = data;
            const updated = { ...user, ...changes, version: user.version + version.increment };
            if (roleId) updated.role = Object.values(roles).find((role) => role.id === roleId);
            draft.users.set(where.id, updated);
            return updated;
          },
        },
        role: { findUnique: async ({ where }) => roles[where.code] },
        passwordResetToken: {
          updateMany: async ({ where, data }) => {
            assertUserLock(where.userId);
            for (const recovery of draft.recoveries) {
              if (recovery.userId === where.userId && recovery.usedAt === where.usedAt) Object.assign(recovery, data);
            }
          },
        },
        team: { findFirst: async ({ where }) => ({ id: where.id, isActive: true }) },
        teamManager: teamLinks('endedAt'),
        teamMember: teamLinks('leftAt'),
        userSession: {
          findUnique: async ({ where }) => {
            const session = byHash(state, where.refreshTokenHash);
            return session ? { userId: session.userId } : null;
          },
          create: async ({ data }) => {
            assertUserLock(data.userId);
            draft.sessions.set(data.id, { ...data, revokedAt: null });
          },
          updateMany: async ({ where, data }) => {
            const candidates = where.id ? [draft.sessions.get(where.id)] : [...draft.sessions.values()].filter((session) => session.userId === where.userId);
            const matching = candidates.filter((session) => session && session.revokedAt === where.revokedAt && (!where.refreshTokenHash || session.refreshTokenHash === where.refreshTokenHash));
            for (const session of matching) {
              assertUserLock(session.userId);
              Object.assign(session, data);
            }
            return { count: matching.length };
          },
        },
        auditEvent: {
          create: async ({ data }) => {
            if (hooks.failAudit) throw new Error('Falha de auditoria simulada');
            draft.audits.push(data);
          },
        },
      };
      try {
        const result = await operation(tx);
        await hooks.beforeCommit?.();
        Object.assign(state, draft);
        return result;
      } finally {
        release?.();
      }
    },
  };
  const app = createApp({ prisma, config });
  const auth = createAuthService({ prisma, config });
  const users = createUserService({ prisma });
  return {
    state, hooks, app, auth, users,
    login: (id = targetId) => auth.login({ email: state.users.get(id).emailNormalized, password }),
    me: (session) => request(app).get('/api/v1/auth/me').auth(session.accessToken, { type: 'bearer' }),
    refresh: (session) => request(app).post('/api/v1/auth/refresh').set('Cookie', `${REFRESH_COOKIE_NAME}=${session.refreshToken}`),
    patch: (session, fields, id = targetId) => request(app).patch(`/api/v1/users/${id}`)
      .auth(session.accessToken, { type: 'bearer' }).send({ reason: 'Alteração fictícia em teste local', ...fields }),
  };
}

describe('revogação após alteração material de acesso', () => {
  it('troca o e-mail de login, invalida a recuperação anterior e encerra as próprias sessões', async () => {
    const db = fixture();
    const account = db.state.users.get(actorId);
    const oldEmail = account.emailNormalized;
    account.recoveryEmailVerified = oldEmail;
    account.recoveryEmailVerifiedAt = new Date();
    db.state.recoveries.push({ userId: actorId, usedAt: null });
    const admin = await db.login(actorId);
    const response = await db.patch(admin, { email: '  NOVO@example.test  ' }, actorId);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.user.email, 'novo@example.test');
    assert.match(response.headers['set-cookie'][0], /^seaf_refresh=;/);
    assert.equal(db.state.users.get(actorId).recoveryEmailVerified, null);
    assert.equal(db.state.users.get(actorId).recoveryEmailVerifiedAt, null);
    assert.ok(db.state.recoveries[0].usedAt instanceof Date);
    assert.equal(db.state.audits.at(-1).beforeJson.email, oldEmail);
    assert.equal(db.state.audits.at(-1).afterJson.revokedSessions, 1);
    assert.equal((await db.me(admin)).status, 401);
    await assert.rejects(db.auth.login({ email: oldEmail, password }), { code: 'INVALID_CREDENTIALS' });
    assert.equal((await db.me(await db.login(actorId))).status, 200);
  });

  it('recusa e-mail duplicado e preserva a conta e suas sessões', async () => {
    const db = fixture();
    const admin = await db.login(actorId);
    const target = await db.login();
    const oldEmail = db.state.users.get(targetId).emailNormalized;
    const response = await db.patch(admin, { email: db.state.users.get(actorId).emailNormalized });

    assert.equal(response.status, 409);
    assert.equal(response.body.error.code, 'EMAIL_ALREADY_IN_USE');
    assert.equal(db.state.users.get(targetId).emailNormalized, oldEmail);
    assert.equal((await db.me(target)).status, 200);
  });

  it('revoga duas sessões e seus refresh tokens na promoção, inclusive com JWT dentro da validade', async () => {
    const db = fixture();
    const admin = await db.login(actorId);
    const sessions = [await db.login(), await db.login()];

    assert.equal((await db.patch(admin, { roleCode: 'MANAGER' })).status, 200);
    const audit = db.state.audits.at(-1);
    assert.equal(audit.action, 'USER_UPDATED');
    assert.equal(audit.actorId, actorId);
    assert.equal(audit.beforeJson.role.code, 'TECHNICIAN');
    assert.equal(audit.afterJson.role.code, 'MANAGER');
    assert.equal(audit.afterJson.revokedSessions, 2);
    assert.equal((await db.me(admin)).status, 200);
    for (const session of sessions) {
      const payload = await verifyAccessToken(session.accessToken, config);
      assert.ok(db.state.sessions.get(payload.sid).revokedAt instanceof Date);
      // Signing a synthetic token with the new role isolates the backend session check.
      const accessToken = await signAccessToken({ userId: targetId, sessionId: payload.sid, roleCode: 'MANAGER' }, config);
      assert.equal((await db.me(session)).status, 401);
      assert.equal((await db.me({ accessToken })).status, 401);
      assert.equal((await db.refresh(session)).status, 401);
    }

    const fresh = await db.login();
    assert.equal((await verifyAccessToken(fresh.accessToken, config)).role, 'MANAGER');
    const me = await db.me(fresh);
    assert.equal(me.status, 200);
    assert.equal(me.body.data.user.role.code, 'MANAGER');
    assert.equal((await db.patch(fresh, { roleCode: 'ADMIN_MASTER' })).status, 403);
  });

  it('permite concluir a alteração do próprio perfil, limpa o cookie e invalida as sessões anteriores', async () => {
    const db = fixture();
    const admin = await db.login(actorId);
    const secondSession = await db.login(actorId);
    const response = await db.patch(admin, { roleCode: 'TECHNICIAN' }, actorId);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.user.role.code, 'TECHNICIAN');
    assert.match(response.headers['set-cookie'][0], /^seaf_refresh=;/);
    assert.equal((await db.me(admin)).status, 401);
    assert.equal((await db.refresh(secondSession)).status, 401);
    assert.equal((await db.patch(await db.login(actorId), { roleCode: 'MANAGER' })).status, 403);
  });

  it('preserva sessões em edição cadastral ou envio do mesmo perfil', async () => {
    const db = fixture();
    const admin = await db.login(actorId);
    const session = await db.login();

    assert.equal((await db.patch(admin, { name: 'Nome fictício revisado' })).status, 200);
    assert.equal((await db.patch(admin, { roleCode: 'TECHNICIAN' })).status, 200);
    assert.equal((await db.me(session)).status, 200);
    assert.equal((await db.refresh(session)).status, 200);
    assert.equal('revokedSessions' in db.state.audits.at(-1).afterJson, false);
  });

  it('reverte perfil e sessões se a auditoria falhar após a revogação', async () => {
    const db = fixture();
    const session = await db.login();
    const auditCount = db.state.audits.length;
    const version = db.state.users.get(targetId).version;
    db.hooks.failAudit = true;

    await assert.rejects(
      db.users.update({ auth: { userId: actorId } }, targetId, { roleCode: 'MANAGER' }),
      /Falha de auditoria simulada/,
    );
    assert.equal(db.state.users.get(targetId).role.code, 'TECHNICIAN');
    assert.equal(db.state.users.get(targetId).version, version);
    assert.equal(db.state.audits.length, auditCount);
    assert.equal((await db.me(session)).status, 200);
    assert.equal((await db.refresh(session)).status, 200);
  });

  it('uma tentativa sem autorização não abre transação nem revoga outras sessões', async () => {
    const db = fixture('TECHNICIAN', 'SECRETARY');
    const operator = await db.login(actorId);
    const session = await db.login();
    const { transactions } = db.hooks;
    const auditCount = db.state.audits.length;

    assert.equal((await db.patch(operator, { roleCode: 'MANAGER' })).status, 403);
    assert.equal(db.hooks.transactions, transactions);
    assert.equal(db.state.audits.length, auditCount);
    assert.equal(db.state.users.get(targetId).role.code, 'TECHNICIAN');
    assert.equal((await db.me(session)).status, 200);
  });

  for (const refreshFirst of [true, false]) {
    it(`serializa refresh concorrente quando ${refreshFirst ? 'o refresh' : 'a promoção'} adquire o lock primeiro`, async () => {
      const db = fixture();
      const session = await db.login();
      const beforeCommit = Promise.withResolvers();
      const allowCommit = Promise.withResolvers();
      const secondLockAttempt = Promise.withResolvers();
      const change = () => db.users.update({ auth: { userId: actorId } }, targetId, { roleCode: 'MANAGER' });
      const rotate = () => db.auth.refresh(session.refreshToken);
      const runFirst = refreshFirst ? rotate : change;
      const runSecond = refreshFirst ? change : rotate;
      db.hooks.beforeCommit = async () => {
        delete db.hooks.beforeCommit;
        beforeCommit.resolve();
        await allowCommit.promise;
      };

      const first = runFirst();
      await Promise.race([beforeCommit.promise, first]);
      db.hooks.onLockAttempt = secondLockAttempt.resolve;
      const second = runSecond();
      const completed = Promise.allSettled([first, second]);
      try {
        await Promise.race([secondLockAttempt.promise, second]);
      } finally {
        allowCommit.resolve();
      }
      const [firstResult, secondResult] = await completed;
      assert.equal(firstResult.status, 'fulfilled');
      if (refreshFirst) {
        assert.equal(secondResult.status, 'fulfilled');
        assert.equal((await db.me(firstResult.value)).status, 401);
        assert.equal((await db.refresh(firstResult.value)).status, 401);
      } else {
        assert.equal(secondResult.status, 'rejected');
        assert.equal(secondResult.reason.code, 'INVALID_REFRESH_TOKEN');
      }
      assert.equal((await db.me(session)).status, 401);
      assert.equal((await db.refresh(session)).status, 401);
      assert.equal(db.state.sessions.size, 1);
      assert.equal([...db.state.sessions.values()].some((row) => row.revokedAt === null), false);
    });
  }

  it('rejeita refresh rotacionado quando o hash anterior mudou enquanto esperava pelo lock', async () => {
    const db = fixture();
    const session = await db.login();
    const [first, second] = await Promise.allSettled([
      db.auth.refresh(session.refreshToken),
      db.auth.refresh(session.refreshToken),
    ]);
    assert.equal(first.status, 'fulfilled');
    assert.equal(second.status, 'rejected');
    assert.equal(second.reason.code, 'INVALID_REFRESH_TOKEN');
    assert.equal([...db.state.sessions.values()][0].refreshTokenHash, hashOpaqueToken(first.value.refreshToken));
  });

  it('recusa uma leitura de sessão cujo perfil diverge do JWT durante uma alteração', async () => {
    const db = fixture();
    const session = await db.login();
    const user = db.state.users.get(targetId);
    db.state.users.set(targetId, { ...user, role: roles.MANAGER });
    assert.equal((await db.me(session)).status, 401);
  });

  for (const [role, pathSegment] of [['MANAGER', 'managers'], ['TECHNICIAN', 'members']]) {
    it(`revoga sessões de ${role} ao atribuir e encerrar vínculo administrativo de equipe`, async () => {
      const db = fixture(role);
      const admin = await db.login(actorId);
      const session = await db.login();
      const path = `/api/v1/teams/${teamId}/${pathSegment}/${targetId}`;

      assert.equal((await request(db.app).post(path).auth(admin.accessToken, { type: 'bearer' })).status, 201);
      assert.equal(db.state.audits.at(-1).afterJson.revokedSessions, 1);
      assert.equal((await db.me(session)).status, 401);

      const fresh = await db.login();
      assert.equal((await request(db.app).delete(path).auth(admin.accessToken, { type: 'bearer' })).status, 204);
      assert.equal(db.state.audits.at(-1).afterJson.revokedSessions, 1);
      assert.equal((await db.refresh(fresh)).status, 401);
    });
  }
});
