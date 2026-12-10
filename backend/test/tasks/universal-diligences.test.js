import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { Readable } from 'node:stream';
import request from 'supertest';
import { netSuspensionMilliseconds } from '../../src/modules/diligences/diligence.policy.js';
import { createTaskSchema } from '../../src/modules/tasks/task.schemas.js';
import { createOutboxService } from '../../src/modules/outbox/outbox.service.js';
import { createDiligenceRouter } from '../../src/modules/diligences/diligence.routes.js';
import { errorHandler } from '../../src/middlewares/error-handler.js';
import { signAccessToken } from '../../src/shared/security/tokens.js';

const config = {
  jwtAccessSecret: 'test-access-secret-1234567890-abcdef',
  jwtRefreshSecret: 'test-refresh-secret-1234567890-abcdef',
  accessTokenTtlSeconds: 900,
};

async function makeAuthHeader(roleCode, userId = 'user-1') {
  const token = await signAccessToken({
    userId,
    roleCode,
    sessionId: 'sess-1',
  }, config);
  return `Bearer ${token}`;
}

test('netSuspensionMilliseconds subtracts overlapping intervals without double-counting', () => {
  const start = new Date('2026-12-01T10:00:00Z');
  const end = new Date('2026-12-01T18:00:00Z'); // 8h = 28_800_000ms
  const overlapA = { startAt: new Date('2026-12-01T09:00:00Z'), endAt: new Date('2026-12-01T12:00:00Z') }; // overlaps 10-12 (2h)
  const overlapB = { startAt: new Date('2026-12-01T11:00:00Z'), endAt: new Date('2026-12-01T13:00:00Z') }; // overlaps 11-13 (total overlap 10-13 = 3h)
  const overlapC = { startAt: new Date('2026-12-01T16:00:00Z'), endAt: null }; // open-ended: overlaps 16-18 (2h)

  const net = netSuspensionMilliseconds(start, end, [overlapA, overlapB, overlapC]);
  // 8h - (3h + 2h) = 3h = 10_800_000ms
  assert.equal(net, 3 * 3_600_000);
});

test('netSuspensionMilliseconds returns 0 when end <= start or fully covered', () => {
  const t1 = new Date('2026-12-01T10:00:00Z');
  const t2 = new Date('2026-12-01T12:00:00Z');
  assert.equal(netSuspensionMilliseconds(t2, t1, []), 0);
  assert.equal(netSuspensionMilliseconds(t1, t2, [{ startAt: t1, endAt: t2 }]), 0);
});

test('createTaskSchema creates generic tasks without process modality fields', () => {
  const parsed = createTaskSchema.parse({
    body: {
      title: 'Tarefa genérica sem modalidade',
      description: 'Descrição objetiva da atividade',
      teamId: '11111111-1111-4111-8111-111111111111',
      userId: '22222222-2222-4222-8222-222222222222',
      priority: 'NORMAL',
      acceptanceDurationMinutes: 240,
      executionDurationMinutes: 1440,
    },
    params: {},
    query: {},
  });
  assert.equal(parsed.body.title, 'Tarefa genérica sem modalidade');
  assert.equal('process' in parsed.body, false);
});

function buildDiligenceMockApp({ roleCode = 'SECRETARY', userId = 'user-1', existingDiligences = [], lockedRuleSetId = null, inbox = {} } = {}) {
  const defaultRuleSet = {
    id: '00000000-0000-4000-8000-000000000101',
    code: 'OPERATIONAL_DEFAULT',
    name: 'Regra Operacional Padrão',
    version: 1,
    maxDiligences: 3,
    suspendOnDispatch: true,
    timeoutPolicy: 'RESUME_ON_CLOSE',
    status: 'APPROVED',
    isDefault: true,
    effectiveFrom: new Date('2026-01-01T00:00:00Z'),
    steps: [
      { position: 1, days: 7, unit: 'BUSINESS_DAYS' },
      { position: 2, days: 5, unit: 'BUSINESS_DAYS' },
      { position: 3, days: 3, unit: 'BUSINESS_DAYS' },
    ],
  };

  const cycle = {
    id: 'cycle-1',
    taskId: 'task-1',
    status: 'IN_PROGRESS',
    version: 1,
    openedAt: new Date('2026-12-01T10:00:00Z'),
    closedAt: null,
    executionDeadlineAt: new Date('2026-12-10T18:00:00Z'),
    diligenceRuleSetId: lockedRuleSetId,
    assignments: [{ userId: 'tech-1', acceptedAt: new Date('2026-12-01T11:00:00Z') }],
  };

  const prisma = {
    $queryRaw: async (strings) => {
      const sql = strings.join(' ');
      if (sql.includes("'task_diligences','task_diligence_events','task_diligence_attachments'")) return [{ count: 3 }];
      if (sql.includes("'diligence_rule_sets','diligence_rule_steps'")) return [{ count: 2 }];
      if (sql.includes("'task_process_bindings'")) return [{ count: 1 }];
      return [{ count: 0 }];
    },
    user: {
      findUnique: async () => ({ id: userId, isActive: true, deletedAt: null, accessVersion: 1, role: { code: roleCode } }),
      findMany: async () => [{ id: 'tech-1', name: 'Técnico 1' }],
    },
    userSession: {
      findFirst: async () => ({
        id: 'sess-1',
        userId,
        lastActivityAt: new Date(),
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        user: { id: userId, isActive: true, deletedAt: null, role: { code: roleCode } },
      }),
    },
    task: {
      findFirst: async () => ({ id: 'task-1', teamId: 'team-1', currentCycle: cycle }),
    },
    taskDiligence: {
      findFirst: inbox.findFirst,
      findMany: inbox.findMany ?? (async () => existingDiligences),
      count: async () => 1,
    },
    taskDiligenceAttachment: { findFirst: inbox.findAttachment },
    taskProcessBinding: {
      findUnique: async () => null, // Sem vínculo com processo administrativo nem SIGADOC
    },
    diligenceRuleSet: {
      findMany: async () => [defaultRuleSet],
      findUnique: async () => defaultRuleSet,
    },
    taskAdministrativeLeave: {
      findMany: async () => [],
    },
    taskRequest: {
      findMany: async () => [],
    },
  };

  const app = express();
  app.use(express.json());
  app.use('/api/v1/tasks', createDiligenceRouter({ prisma, config, taskFiles: {
    openPublished: async () => ({ createReadStream: () => Readable.from('arquivo') }),
  } }));
  app.use(errorHandler);
  return app;
}

test('GET /tasks/:taskId/diligences enables universal diligences for task without SIGADOC/process binding and preserves ADMIN_MASTER restriction', async () => {
  const secApp = buildDiligenceMockApp({ roleCode: 'SECRETARY', userId: 'sec-1' });
  const secRes = await request(secApp)
    .get('/api/v1/tasks/11111111-1111-4111-8111-111111111111/diligences')
    .set('Authorization', await makeAuthHeader('SECRETARY', 'sec-1'));

  assert.equal(secRes.status, 200);
  assert.equal(secRes.body.data.applicable, true);
  assert.equal(secRes.body.data.canWork, true);
  assert.equal(secRes.body.data.canDraft, true);
  assert.equal(secRes.body.data.max, 3);
  assert.equal(secRes.body.data.ruleSet.name, 'Regra Operacional Padrão');
  assert.deepEqual(secRes.body.data.ruleSet.nextStep, { position: 1, days: 7, unit: 'BUSINESS_DAYS' });

  const adminApp = buildDiligenceMockApp({ roleCode: 'ADMIN_MASTER', userId: 'admin-1' });
  const adminRes = await request(adminApp)
    .get('/api/v1/tasks/11111111-1111-4111-8111-111111111111/diligences')
    .set('Authorization', await makeAuthHeader('ADMIN_MASTER', 'admin-1'));

  assert.equal(adminRes.status, 200);
  assert.equal(adminRes.body.data.applicable, true);
  assert.equal(adminRes.body.data.canWork, false);
  assert.equal(adminRes.body.data.canDraft, false);
  assert.equal(adminRes.body.data.canManage, false);
});

test('GET /tasks/:taskId/diligences blocks 4th diligence in same cycle after 3 used', async () => {
  const threeUsed = [
    { id: 'd1', cycleId: 'cycle-1', ordinal: 1, status: 'CLOSED_MET', suspendFrom: null, suspendUntil: null, events: [] },
    { id: 'd2', cycleId: 'cycle-1', ordinal: 2, status: 'CLOSED_MET', suspendFrom: null, suspendUntil: null, events: [] },
    { id: 'd3', cycleId: 'cycle-1', ordinal: 3, status: 'CLOSED_MET', suspendFrom: null, suspendUntil: null, events: [] },
  ];
  const app = buildDiligenceMockApp({ roleCode: 'MANAGER', userId: 'mgr-1', existingDiligences: threeUsed });
  const res = await request(app)
    .get('/api/v1/tasks/11111111-1111-4111-8111-111111111111/diligences')
    .set('Authorization', await makeAuthHeader('MANAGER', 'mgr-1'));

  assert.equal(res.status, 200);
  assert.equal(res.body.data.used, 3);
  assert.equal(res.body.data.max, 3);
  assert.equal(res.body.data.canDraft, false);
});

test('caixa e anexos usam a identidade do destinatário nos quatro perfis, sem consultar a equipe do usuário', async (t) => {
  const id = 'a1000000-0000-4000-8000-000000000001';
  const attachmentId = 'a1000000-0000-4000-8000-000000000002';
  const path = '/api/v1/tasks/diligences/inbox';
  const userId = 'destinatario';
  const attachment = { id: attachmentId, originalName: 'pedido.txt', mimeType: 'text/plain', sizeBytes: 7 };
  const item = {
    id, taskId: 'tarefa-origem', ordinal: 1, status: 'SENT', sentAt: new Date(),
    dueAt: new Date(), days: 7, unit: 'BUSINESS_DAYS',
    task: { team: { name: 'Equipe de origem' } },
    cycle: { version: 1, closedAt: null, status: 'IN_PROGRESS', currentForTask: { id: 'tarefa-origem' } },
    events: [{ kind: 'SEND', details: 'Pedido de informações', actor: { name: 'Remetente' }, attachments: [{ attachment }] }],
  };
  function permitted(where) {
    assert.deepEqual(where.recipient, { isActive: true, deletedAt: null });
    assert.equal(where.recipientType, 'INTERNAL');
    assert.deepEqual(where.task, { deletedAt: null });
    assert.deepEqual(where.sentAt, { not: null });
    return where.recipientId === userId && (!where.id || where.id === id);
  }
  for (const roleCode of ['ADMIN_MASTER', 'SECRETARY', 'MANAGER', 'TECHNICIAN']) {
    await t.test(roleCode, async () => {
      const inbox = {
        findFirst: async ({ where, select }) => {
          assert.ok(!select.task.select.currentCycle && !select.task.select.comment);
          return permitted(where) ? item : null;
        },
        findMany: async ({ where }) => {
          assert.deepEqual(where.status.in, ['SENT', 'WAITING_RESPONSE']);
          return permitted(where) ? [item] : [];
        },
        findAttachment: async ({ where }) => {
          assert.deepEqual(where.attachment, { deletedAt: null });
          return permitted(where.event.diligence) && where.attachmentId === attachmentId ? { attachment } : null;
        },
      };
      const own = request(buildDiligenceMockApp({ roleCode, userId, inbox }));
      const header = await makeAuthHeader(roleCode, userId);
      const list = await own.get(path).set('Authorization', header);
      assert.equal(list.status, 200);
      assert.equal(list.body.data.items.length, 1);
      const detail = await own.get(path + '/' + id).set('Authorization', header);
      assert.equal(detail.status, 200);
      assert.deepEqual([detail.body.data.team, detail.body.data.sender], ['Equipe de origem', 'Remetente']);
      assert.equal(detail.body.data.task, undefined);
      assert.equal(detail.body.data.events, undefined);
      assert.equal(detail.body.data.canReceive, true);
      const content = await own.get(path + '/' + id + '/attachments/' + attachmentId).set('Authorization', header);
      assert.equal(content.status, 200);
      assert.equal(content.text, 'arquivo');
      const otherAttachment = 'a1000000-0000-4000-8000-000000000003';
      assert.equal((await own.get(path + '/' + id + '/attachments/' + otherAttachment).set('Authorization', header)).status, 404);
      assert.equal((await own.get(path + '/' + otherAttachment).set('Authorization', header)).status, 404);
      const outsider = request(buildDiligenceMockApp({ roleCode, userId: 'terceiro', inbox }));
      const otherHeader = await makeAuthHeader(roleCode, 'terceiro');
      assert.equal((await outsider.get(path + '/' + id).set('Authorization', otherHeader)).status, 404);
      assert.equal((await outsider.get(path + '/' + id + '/attachments/' + attachmentId).set('Authorization', otherHeader)).status, 404);
    });
  }
});

test('avisa o destinatário uma vez e mantém o link da tarefa restrito à equipe', async () => {
  const notifications = new Map();
  const task = { currentCycleId: 'cycle', teamId: 'team', currentCycle: { assignments: [{ userId: 'recipient' }] } };
  const tx = {
    taskDiligence: {
      findFirst: async ({ where }) => {
        assert.equal(where.recipientType, 'INTERNAL');
        assert.deepEqual(where.recipient, { isActive: true, deletedAt: null });
        return { recipientId: 'recipient' };
      },
      findUnique: async () => ({ recipientId: 'recipient', taskId: 'task', cycleId: 'cycle', task }),
    },
    teamManager: { findMany: async () => [{ userId: 'manager' }] },
    notificationPreference: { findUnique: async () => null },
    notification: { upsert: async ({ where, create }) => notifications.set(where.id, create) },
  };
  const service = createOutboxService({
    config: { appBaseUrl: 'http://localhost:5173' },
    emailSender: { send: async () => assert.fail('Diligências não devem enviar e-mail') },
  });
  const payload = { taskId: 'task', cycleId: 'cycle', diligenceId: 'diligence' };
  const general = { id: 'send', eventType: 'DILIGENCE_SEND', payloadJson: { ...payload, recipientInbox: true } };
  const direct = { id: 'inbox', eventType: 'DILIGENCE_INBOX_SENT', payloadJson: payload };
  for (const event of [general, direct, general, direct]) await service.processEvent(tx, event);
  assert.deepEqual(Array.from(notifications.values(), ({ userId, entityType, entityId }) => ({ userId, entityType, entityId })), [
    { userId: 'manager', entityType: 'Task', entityId: 'task' },
    { userId: 'recipient', entityType: 'TaskDiligence', entityId: 'diligence' },
  ]);
});
