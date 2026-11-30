import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { it } from 'node:test';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createAuthService } from '../../src/modules/auth/auth.service.js';
import { issueSession } from '../../src/modules/auth/session.service.js';
import { sessionEndReason } from '../../src/modules/auth/session-policy.js';
import { hashOpaqueToken, verifyAccessToken } from '../../src/shared/security/tokens.js';
import { REFRESH_COOKIE_NAME } from '../../src/shared/security/cookies.js';

const start = Date.UTC(2026, 10, 27, 12);
const config = {
  jwtAccessSecret: 'synthetic-only-signature-secret-for-s05-tests',
  accessTokenTtlSeconds: 1800, cookieSecure: true, mailEnabled: false,
  sessionPrivilegedIdleSeconds: 900, sessionIdleSeconds: 1800, sessionAbsoluteSeconds: 28_800,
  sessionActivityIntervalSeconds: 15,
};

function fixture(t) {
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const hooks = {};
  const rows = new Map();
  const user = {
    id: randomUUID(), role: { code: 'TECHNICIAN' },
    name: 'Titular de teste', emailNormalized: 'owner@example.test', isActive: true, deletedAt: null,
  };
  let queue = Promise.resolve();
  const matching = (where) => [...rows.values()].find((row) =>
    Object.entries(where).every(([field, value]) => field === 'expiresAt'
      ? row.expiresAt > value.gt
      : field === 'user' || row[field] === value),
  );
  const prisma = {
    user: { findFirst: async () => user },
    userSession: {
      create: async ({ data }) => rows.set(data.id, { ...data, revokedAt: null }),
      findUnique: async ({ where }) => matching(where) ?? null,
      findFirst: async ({ where }) => {
        const row = matching(where);
        return row ? { ...row, user } : null;
      },
      updateMany: async ({ where, data }) => {
        const row = matching(where);
        if (row) Object.assign(row, data);
        return { count: Number(Boolean(row)) };
      },
    },
    $queryRaw: async ({ strings, values }) => {
      const sql = strings.join('?');
      if (sql.includes('FROM users ')) {
        await hooks.userLocked?.();
        return [{ id: user.id }];
      }
      const [key, userId] = values;
      const row = matching({ ...(sql.includes('refreshTokenHash =') ? { refreshTokenHash: key } : { id: key }), userId });
      return row ? [{ ...row, checkedAt: new Date() }] : [];
    },
    $executeRaw: async ({ strings, values }) => {
      const sql = strings.join('?');
      assert.match(sql, /SET lastActivityAt = UTC_TIMESTAMP/);
      assert.match(sql, /AND revokedAt IS NULL AND expiresAt > UTC_TIMESTAMP/);
      const [id, userId, idle, minimum] = values;
      const row = matching({ id, userId, revokedAt: null });
      const age = row?.lastActivityAt == null ? Infinity : Date.now() - row.lastActivityAt.getTime();
      if (row && row.expiresAt > new Date() && age < idle * 1000 && age >= minimum * 1000) {
        row.lastActivityAt = new Date();
        return 1;
      }
      return 0;
    },
    $transaction: async (operation) => {
      const previous = queue;
      const release = Promise.withResolvers();
      queue = release.promise;
      await previous;
      try { return await operation(prisma); }
      finally { release.resolve(); }
    },
  };
  const auth = createAuthService({ prisma, config });
  const app = createApp({ prisma, config });
  const cookie = (session) => `${REFRESH_COOKIE_NAME}=${session.refreshToken}`;
  return {
    at: (seconds) => t.mock.timers.setTime(start + seconds * 1000),
    hooks, rows, user, auth,
    login: () => issueSession(prisma, user, config),
    me: (session) => request(app).get('/api/v1/auth/me').auth(session.accessToken, { type: 'bearer' }),
    poke: (session) => request(app).post('/api/v1/auth/activity').auth(session.accessToken, { type: 'bearer' }),
    refresh: (session, id) => request(app).post('/api/v1/auth/refresh').set('Cookie', cookie(session)).set('x-seaf-session', id ?? session.timing.id),
  };
}

it('aplica as janelas por perfil e reprova linhas antigas sem inventar atividade', async (t) => {
  const db = fixture(t);
  const session = await db.login();
  const row = db.rows.get(session.timing.id);
  for (const role of ['ADMIN_MASTER', 'SECRETARY', 'MANAGER', 'TECHNICIAN']) {
    const limit = ['ADMIN_MASTER', 'SECRETARY'].includes(role) ? 900 : 1800;
    assert.equal(sessionEndReason(row, config, role, start + limit * 1000 - 1), null);
    assert.equal(sessionEndReason(row, config, role, start + limit * 1000), 'SESSION_IDLE_EXPIRED');
  }
  row.lastActivityAt = null;
  assert.equal((await db.me(session)).status, 401);
  assert.equal((await db.refresh(session)).status, 401);
  assert.equal(row.lastActivityAt, null);
});

it('polling e refresh contínuos recusam a sessão no limite de inatividade', async (t) => {
  const db = fixture(t);
  const first = await db.login();
  let refreshToken = first.refreshToken;
  let accessToken = first.accessToken;
  for (const second of [30, 300, 870, 900, 1200, 1500, 1799]) {
    db.at(second);
    const response = await db.auth.refresh(refreshToken);
    assert.equal(response.timing.idleExpiresAt, start + 1800_000);
    refreshToken = response.refreshToken;
    accessToken = response.accessToken;
    assert.equal((await db.me({ accessToken })).status, 200);
  }
  db.at(1800);
  assert.equal((await db.me({ accessToken })).body.error.code, 'SESSION_IDLE_EXPIRED');
  assert.equal((await db.poke({ accessToken })).body.error.code, 'SESSION_IDLE_EXPIRED');
  await assert.rejects(db.auth.refresh(refreshToken), { code: 'SESSION_IDLE_EXPIRED' });
  assert.equal(db.rows.get(first.timing.id).lastActivityAt.getTime(), start);
});

it('atividade válida estende somente a sua sessão e respeita o intervalo mínimo', async (t) => {
  const db = fixture(t);
  const first = await db.login();
  const other = await db.login();
  db.at(14);
  assert.equal((await db.poke(first)).body.data.timing.idleExpiresAt, start + 1800_000);
  db.at(15);
  const refreshed = (await db.poke(first)).body.data.timing;
  assert.equal(refreshed.idleExpiresAt, start + 1815_000);
  assert.equal(refreshed.absoluteExpiresAt, first.timing.absoluteExpiresAt);
  assert.equal(db.rows.get(other.timing.id).lastActivityAt.getTime(), start);
  db.at(1800);
  assert.equal((await db.refresh(other)).status, 401);
  assert.equal((await db.refresh(first)).status, 200);
});

it('o teto absoluto vence com atividade contínua e limita JWT e cookie', async (t) => {
  const db = fixture(t);
  const session = await db.login();
  assert.equal((await verifyAccessToken(session.accessToken, config)).exp, start / 1000 + 900);
  let credentials = session;
  for (let second = 600; second <= 28_200; second += 600) {
    db.at(second);
    const response = await db.auth.refresh(credentials.refreshToken);
    assert.equal((await db.poke(response)).status, 200);
    credentials = response;
  }
  db.at(28_795);
  const response = await db.refresh(credentials);
  assert.equal(response.status, 200);
  assert.match(response.headers['set-cookie'][0], /Max-Age=5(?:;|$)/);
  const token = response.body.data.accessToken;
  assert.equal((await verifyAccessToken(token, config)).exp, start / 1000 + 28_800);
  const cookie = response.headers['set-cookie'][0].split(';')[0];
  credentials.refreshToken = cookie.slice(REFRESH_COOKIE_NAME.length + 1);
  db.at(28_800);
  assert.equal((await db.refresh(credentials)).body.error.code, 'SESSION_ABSOLUTE_EXPIRED');
});

it('uma atividade iniciada antes do limite não reativa a sessão depois da espera', async (t) => {
  const db = fixture(t);
  const original = await db.login();
  db.at(1799);
  const credentials = await db.auth.refresh(original.refreshToken);
  const locked = Promise.withResolvers();
  const allow = Promise.withResolvers();
  db.hooks.userLocked = async () => { locked.resolve(); await allow.promise; };
  const activity = db.poke(credentials).then((response) => response);
  await locked.promise;
  db.at(1800);
  allow.resolve();
  const response = await activity;
  assert.equal(response.body.error.code, 'SESSION_IDLE_EXPIRED');
  assert.equal(db.rows.get(original.timing.id).lastActivityAt.getTime(), start);
});

for (const stop of ['expiry', 'revoke']) {
  it(`refresh após esperar pelo lock respeita ${stop === 'expiry' ? 'a expiração' : 'a revogação'}`, async (t) => {
    const db = fixture(t);
    const credentials = await db.login();
    const locked = Promise.withResolvers();
    const allow = Promise.withResolvers();
    db.hooks.userLocked = async () => { locked.resolve(); await allow.promise; };
    db.at(1799);
    const refresh = db.refresh(credentials).then((response) => response);
    await locked.promise;
    const row = db.rows.get(credentials.timing.id);
    if (stop === 'expiry') db.at(1800);
    else row.revokedAt = new Date();
    allow.resolve();
    assert.equal((await refresh).status, 401);
    assert.equal(row.refreshTokenHash, hashOpaqueToken(credentials.refreshToken));
    assert.equal(row.lastActivityAt.getTime(), start);
  });
}

it('o refresh da aba antiga não adota outra sessão que assumiu seu cookie', async (t) => {
  const db = fixture(t);
  const original = await db.login();
  const other = await db.login();
  assert.equal((await db.refresh(other, original.timing.id)).status, 401);
  assert.equal(db.rows.get(other.timing.id).refreshTokenHash, hashOpaqueToken(other.refreshToken));
  assert.equal((await db.me(other)).status, 200);
});
