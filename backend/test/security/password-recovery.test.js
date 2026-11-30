import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { it } from 'node:test';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createAuthService } from '../../src/modules/auth/auth.service.js';
import { createOutboxService } from '../../src/modules/outbox/outbox.service.js';
import { unseal } from '../../src/shared/security/auth-secrets.js';
import { hashPassword, verifyPassword } from '../../src/shared/security/password.js';
import { hashOpaqueToken, verifyAccessToken } from '../../src/shared/security/tokens.js';
import { REFRESH_COOKIE_NAME } from '../../src/shared/security/cookies.js';

const config = {
  jwtAccessSecret: 'synthetic-s03-signing-key-not-used-in-any-environment',
  authDataEncryptionKey: 'ab'.repeat(32),
  accessTokenTtlSeconds: 900, refreshTokenTtlDays: 1, passwordResetTtlMinutes: 30,
  loginWindowMinutes: 15, loginMaxAttempts: 100, cookieSecure: true, mailEnabled: false,
  appBaseUrl: 'https://seaf.example.test',
};
const password = 'Initial-Synthetic-12';
const nextPassword = 'Changed-Synthetic-34';
const passwordHash = await hashPassword(password);
const reason = 'Solicitação fictícia do titular';
const [actorId, userId] = [randomUUID(), randomUUID()];
const email = 'owner@example.test';

function fixture({ verified = true, actorRole = 'ADMIN_MASTER' } = {}) {
  const users = [
    { id: actorId, emailNormalized: 'operator@example.test', role: { code: actorRole } },
    { id: userId, emailNormalized: email, role: { code: 'TECHNICIAN' } },
  ].map((user) => ({
    ...user, passwordHash, version: 0, isActive: true, deletedAt: null,
    recoveryEmailVerified: verified ? user.emailNormalized : null,
    recoveryEmailVerifiedAt: verified ? new Date('2026-01-01T00:00:00.000Z') : null,
  }));
  const state = { users, sessions: [], recoveries: [], outbox: [], audits: [], deliveries: [] };
  const hooks = {};
  let queue = Promise.resolve();
  const matches = (row, where) => Object.entries(where).every(([key, value]) => row[key] === value);
  const find = (rows, where) => rows.find((row) => matches(row, where));
  const updateMany = (rows, where, data) => {
    const selected = rows.filter((row) => matches(row, where));
    selected.forEach((row) => Object.assign(row, data));
    return { count: selected.length };
  };
  const prisma = {
    user: {
      findFirst: async ({ where }) => structuredClone(find(state.users, where)),
      findUnique: async ({ where }) => structuredClone(find(state.users, where)),
    },
    userSession: {
      findFirst: async ({ where }) => {
        const { user, expiresAt, ...sessionWhere } = where;
        const session = find(state.sessions, sessionWhere);
        const owner = session && find(state.users, { ...user, id: session.userId });
        return owner && session.expiresAt > expiresAt.gt ? { ...session, user: owner } : null;
      },
    },
    passwordResetToken: {
      findUnique: async ({ where, include }) => {
        const row = find(state.recoveries, where);
        if (row) return { ...row, ...(include && { user: find(state.users, { id: row.userId }) }) };
        return null;
      },
    },
    emailDelivery: {
      upsert: async ({ create }) => {
        let row = find(state.deliveries, { outboxEventId: create.outboxEventId, recipient: create.recipient });
        if (!row) {
          row = { ...create, attemptCount: 0 };
          state.deliveries.push(row);
        }
        return row;
      },
      update: async ({ where, data }) => Object.assign(find(state.deliveries, where), data),
    },
    $transaction: async (operation) => {
      let draft;
      let release;
      let lockedUserId;
      const assertLocked = (id) => assert.equal(id, lockedUserId);
      const write = (step, change) => {
        if (hooks.fail === step) throw new Error('Falha sintética');
        return change();
      };
      const tx = {
        $queryRaw: async ({ strings, values }) => {
          const sql = strings.join('?');
          assert.match(sql, /FOR UPDATE/);
          if (sql.includes('FROM users')) {
            const previous = queue;
            const gate = Promise.withResolvers();
            queue = gate.promise;
            release = gate.resolve;
            hooks.onLockAttempt?.();
            await previous;
            draft = structuredClone(state);
            [lockedUserId] = values;
            return [{ id: lockedUserId }];
          }
          assert.match(sql, /FROM user_sessions/);
          const [refreshTokenHash, id] = values;
          assertLocked(id);
          return draft.sessions.filter((row) => matches(row, { refreshTokenHash, userId: id }));
        },
        user: {
          findFirst: async ({ where }) => {
            assertLocked(where.id);
            return find(draft.users, where);
          },
          update: async ({ where, data }) => {
            assertLocked(where.id);
            return write('user', () => {
              const user = find(draft.users, where);
              const { version, ...changes } = data;
              return Object.assign(user, changes, { version: user.version + version.increment });
            });
          },
        },
        userSession: {
          findUnique: async ({ where }) => find(state.sessions, where),
          create: async ({ data }) => {
            assertLocked(data.userId);
            draft.sessions.push({ ...data, revokedAt: null });
          },
          updateMany: async ({ where, data }) => {
            assertLocked(where.userId ?? find(draft.sessions, { id: where.id })?.userId);
            return write('sessions', () => updateMany(draft.sessions, where, data));
          },
        },
        passwordResetToken: {
          findUnique: async ({ where }) => {
            const row = find(draft.recoveries, where);
            if (row) assertLocked(row.userId);
            return row;
          },
          updateMany: async ({ where, data }) => {
            assertLocked(where.userId);
            return write('invalidate', () => updateMany(draft.recoveries, where, data));
          },
          create: async ({ data }) => {
            assertLocked(data.userId);
            return write('issue', () => draft.recoveries.push({ ...data, usedAt: null }));
          },
        },
        outboxEvent: { create: async ({ data }) => write('outbox', () => draft.outbox.push(data)) },
        auditEvent: { create: async ({ data }) => write('audit', () => draft.audits.push(data)) },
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
  const auth = createAuthService({ prisma, config });
  const app = createApp({ prisma, config });
  return {
    prisma, state, hooks, auth,
    login: (address = email, value = password) => auth.login({ email: address, password: value }),
    start: (operator, data = { reason }, id = userId) => request(app).post(`/api/v1/users/${id}/password-reset`).auth(operator.accessToken, { type: 'bearer' }).send(data),
    forgot: (address = email) => request(app).post('/api/v1/auth/password/forgot').send({ email: address }),
    reset: (token) => request(app).post('/api/v1/auth/password/reset').send({ token, password: nextPassword }),
    me: (session) => request(app).get('/api/v1/auth/me').auth(session.accessToken, { type: 'bearer' }),
    refresh: (session) => request(app).post('/api/v1/auth/refresh').set('Cookie', `${REFRESH_COOKIE_NAME}=${session.refreshToken}`),
  };
}

const tokenFrom = ({ payloadJson }) => unseal(payloadJson.tokenCiphertext, payloadJson.resetId, config);
const invalid = (error) => error.status === 400 && error.code === 'INVALID_RESET_TOKEN';
const adminStart = (db) => db.auth.requestAdministrativeRecovery({ userId, actorId, reason, correlationId: randomUUID() });

it('recusa operador sem permissão, campos administrativos extras e canal não verificado sem alterar estado', async () => {
  const unauthorized = fixture({ actorRole: 'SECRETARY' });
  const secretary = await unauthorized.login('operator@example.test');
  const before = structuredClone(unauthorized.state);
  assert.equal((await unauthorized.start(secretary)).status, 403);
  assert.deepEqual(unauthorized.state, before);

  const db = fixture({ verified: false });
  const admin = await db.login('operator@example.test');
  await db.login();
  const initial = structuredClone(db.state);
  for (const fields of [{ password }, { email: 'other@example.test' }, { recipient: 'other@example.test' }]) {
    assert.equal((await db.start(admin, { reason, ...fields })).status, 400);
  }
  const rejected = await db.start(admin);
  assert.equal(rejected.status, 409);
  assert.equal(rejected.body.error.code, 'RECOVERY_CHANNEL_UNAVAILABLE');
  assert.deepEqual(db.state, initial);
  const [known, unknown] = await Promise.all([db.forgot(), db.forgot('unknown@example.test')]);
  assert.equal(known.status, 202);
  assert.deepEqual(known.body, unknown.body);
  assert.deepEqual(db.state, initial);
});

it('inicia recuperação, revoga duas sessões e entrega só na caixa verificada com token protegido', async () => {
  const db = fixture();
  const admin = await db.login('operator@example.test');
  const sessions = [await db.login(), await db.login()];
  assert.equal((await db.forgot()).status, 202);
  const old = db.state.outbox[0];
  const response = await db.start(admin);
  assert.equal(response.status, 202);
  assert.deepEqual(response.body, { data: { status: 'QUEUED' } });
  assert.equal(db.state.users[1].passwordHash, passwordHash);
  assert.equal(db.state.recoveries.filter((row) => !row.usedAt).length, 1);
  assert.equal(db.state.audits.at(-1).afterJson.revokedSessions, 2);

  const event = db.state.outbox.at(-1);
  const token = tokenFrom(event);
  assert.equal(db.state.recoveries.at(-1).tokenHash, hashOpaqueToken(token));
  assert.ok(!JSON.stringify(db.state.audits).includes(token));
  assert.ok(!JSON.stringify(event).includes(token));
  for (const session of sessions) {
    assert.equal((await db.me(session)).status, 401);
    assert.equal((await db.refresh(session)).status, 401);
  }

  const delivery = [];
  const worker = createOutboxService({
    config, emailSender: { testMode: false, send: async (notice) => {
      delivery.push(notice);
      return { status: 'SENT', sentAt: new Date() };
    } },
  });
  assert.equal((await worker.processEvent(db.prisma, old)).skipped, true);
  assert.equal((await db.reset(tokenFrom(old))).status, 400);
  await worker.processEvent(db.prisma, event);
  await worker.processEvent(db.prisma, event);
  assert.deepEqual(delivery.map((notice) => notice.to), [email]);
  assert.ok(delivery[0].body.includes(token));
  const reset = await db.reset(token);
  assert.equal(reset.status, 204);
  assert.equal(reset.headers['set-cookie'], undefined);
  assert.equal((await db.reset(token)).status, 400);
  assert.equal(await verifyPassword(db.state.users[1].passwordHash, nextPassword), true);
  assert.equal((await db.me(await db.login(email, nextPassword))).status, 200);
});

it('autoatendimento administrativo limpa o cookie e encerra a sessão', async () => {
  const db = fixture();
  const admin = await db.login('operator@example.test');
  const response = await db.start(admin, { reason }, actorId);
  assert.equal(response.status, 202);
  assert.match(response.headers['set-cookie'][0], /^seaf_refresh=;/);
  assert.equal((await db.me(admin)).status, 401);
});

it('protege contra expiração, mudança do endereço e tokens sem vínculo da versão anterior', async () => {
  const db = fixture();
  const worker = createOutboxService({ config, emailSender: {
    testMode: false, send: async () => assert.fail('O worker não deve enviar mensagens antigas'),
  } });
  await adminStart(db);
  db.state.recoveries.at(-1).expiresAt = new Date(0);
  const expired = db.state.outbox.at(-1);
  await assert.rejects(db.auth.resetPassword({ token: tokenFrom(expired), password: nextPassword }), invalid);
  assert.equal((await worker.processEvent(db.prisma, expired)).skipped, true);

  await adminStart(db);
  const previous = db.state.outbox.at(-1);
  db.state.users[1].emailNormalized = 'changed@example.test';
  assert.equal((await worker.processEvent(db.prisma, previous)).skipped, true);
  await assert.rejects(db.auth.resetPassword({ token: tokenFrom(previous), password: nextPassword }), invalid);
  db.state.users[1].emailNormalized = email;
  db.state.users[1].recoveryEmailVerifiedAt = new Date('2026-02-01T00:00:00.000Z');
  assert.equal((await worker.processEvent(db.prisma, previous)).skipped, true);

  await adminStart(db);
  const legacy = db.state.outbox.at(-1);
  db.state.recoveries.at(-1).recoveryEmail = null;
  assert.equal((await worker.processEvent(db.prisma, legacy)).skipped, true);
  await assert.rejects(db.auth.resetPassword({ token: tokenFrom(legacy), password: nextPassword }), invalid);
});

it('serializa dois consumos concorrentes e emite uma única auditoria de conclusão', async () => {
  const db = fixture();
  await adminStart(db);
  const token = tokenFrom(db.state.outbox[0]);
  const responses = await Promise.all([db.reset(token), db.reset(token)]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [204, 400]);
  assert.equal(db.state.audits.filter((audit) => audit.action === 'PASSWORD_RESET_COMPLETED').length, 1);
});

it('reverte todas as gravações administrativas e de consumo ao falhar em cada etapa', async () => {
  const db = fixture();
  await db.login();
  await db.auth.requestPasswordReset(email);
  const initial = structuredClone(db.state);
  for (const step of ['user', 'sessions', 'invalidate', 'issue', 'outbox', 'audit']) {
    db.hooks.fail = step;
    await assert.rejects(adminStart(db), /Falha sintética/);
    assert.deepEqual(db.state, initial, step);
  }
  const token = tokenFrom(db.state.outbox[0]);
  for (const step of ['user', 'sessions', 'invalidate', 'audit']) {
    db.hooks.fail = step;
    await assert.rejects(db.auth.resetPassword({ token, password: nextPassword }), /Falha sintética/);
    assert.deepEqual(db.state, initial, step);
  }
});

it('uma rotação e um login iniciados antes do commit da troca não deixam sessões válidas', async () => {
  const db = fixture();
  await adminStart(db);
  const session = await db.login();
  const token = tokenFrom(db.state.outbox[0]);
  const priorSid = (await verifyAccessToken(session.accessToken, config)).sid;
  const holding = Promise.withResolvers();
  const release = Promise.withResolvers();
  db.hooks.beforeCommit = async () => {
    delete db.hooks.beforeCommit;
    holding.resolve();
    await release.promise;
  };
  const reset = db.auth.resetPassword({ token, password: nextPassword });
  await Promise.race([holding.promise, reset]);
  const waiting = Promise.withResolvers();
  let waitingCount = 0;
  db.hooks.onLockAttempt = () => { if (++waitingCount === 2) waiting.resolve(); };
  const attempts = Promise.allSettled([db.login(), db.auth.refresh(session.refreshToken)]);
  try {
    await Promise.race([waiting.promise, attempts]);
  } finally {
    release.resolve();
  }
  await reset;
  assert.deepEqual((await attempts).map((result) => result.reason?.code), ['INVALID_CREDENTIALS', 'INVALID_REFRESH_TOKEN']);
  assert.equal((await db.me(session)).status, 401);
  assert.equal(db.state.sessions.length, 1);
  assert.equal(db.state.sessions[0].id, priorSid);
});

for (const operation of ['login', 'refresh']) {
  it(`a troca revoga a sessão se ${operation} confirmar primeiro`, async () => {
    const db = fixture();
    await adminStart(db);
    const token = tokenFrom(db.state.outbox[0]);
    const original = await db.login();
    const holding = Promise.withResolvers();
    const release = Promise.withResolvers();
    db.hooks.beforeCommit = async () => {
      delete db.hooks.beforeCommit;
      holding.resolve();
      await release.promise;
    };
    const session = operation === 'login' ? db.login() : db.auth.refresh(original.refreshToken);
    await Promise.race([holding.promise, session]);
    const waiting = Promise.withResolvers();
    db.hooks.onLockAttempt = waiting.resolve;
    const reset = db.auth.resetPassword({ token, password: nextPassword });
    try {
      await Promise.race([waiting.promise, reset]);
    } finally {
      release.resolve();
    }
    const [issued] = await Promise.all([session, reset]);
    assert.equal((await db.me(issued)).status, 401);
    assert.equal((await db.refresh(issued)).status, 401);
    assert.equal((await db.me(original)).status, 401);
  });
}

it('retry de entrega não restaura validade após substituição da recuperação pública', async () => {
  const db = fixture();
  await adminStart(db);
  const old = db.state.outbox[0];
  let attempts = 0;
  const worker = createOutboxService({ config, emailSender: {
    testMode: false, send: async () => {
      attempts += 1;
      return { status: 'FAILED', lastError: 'Falha SMTP fictícia' };
    },
  } });
  await assert.rejects(worker.processEvent(db.prisma, old), /Falha na entrega/);
  await db.auth.requestPasswordReset(email);
  assert.equal((await worker.processEvent(db.prisma, old)).skipped, true);
  assert.equal(attempts, 1);
  await assert.rejects(db.auth.resetPassword({ token: tokenFrom(old), password: nextPassword }), invalid);
  assert.equal(db.state.recoveries.filter((row) => !row.usedAt).length, 1);
});
