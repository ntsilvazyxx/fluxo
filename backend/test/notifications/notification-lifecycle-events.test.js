import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createOutboxService } from '../../src/modules/outbox/outbox.service.js';

const makePrismaMock = () => {
  const notifications = [];
  const preferences = new Map();

  return {
    notification: {
      upsert: async ({ where, create }) => {
        const existing = notifications.find((n) => n.id === where.id);
        if (existing) return existing;
        notifications.push(create);
        return create;
      },
      findMany: async () => notifications,
    },
    notificationPreference: {
      findUnique: async ({ where }) => preferences.get(`${where.userId_notificationType.userId}:${where.userId_notificationType.notificationType}`),
    },
    taskAssignment: {
      findUnique: async ({ where }) => {
        if (where.id === 'asg-10') return { userId: 'tech-1' };
        return null;
      },
    },
    taskRequest: {
      findUnique: async ({ where }) => {
        if (where.id === 'req-return-1') {
          return {
            assignment: { userId: 'tech-1' },
            decidedById: null,
            cycle: {
              task: {
                createdById: 'creator-1',
                team: { managers: [{ userId: 'manager-1' }] },
              },
            },
          };
        }
        if (where.id === 'req-return-decided') {
          return {
            assignment: { userId: 'tech-1' },
            decidedById: 'manager-1',
            cycle: {
              task: {
                createdById: 'creator-1',
                team: { managers: [{ userId: 'manager-1' }] },
              },
            },
          };
        }
        return null;
      },
    },
    taskCycle: {
      findUnique: async ({ where }) => {
        if (where.id === 'cycle-100') {
          return {
            assignments: [{ userId: 'tech-1' }],
            task: {
              createdById: 'creator-1',
              team: { managers: [{ userId: 'manager-1' }] },
            },
          };
        }
        if (where.id === 'cycle-reopened') {
          return {
            assignments: [],
            task: {
              createdById: 'creator-1',
              team: { managers: [{ userId: 'manager-1' }] },
            },
          };
        }
        if (where.id === 'cycle-prev') {
          return {
            assignments: [{ userId: 'tech-prev' }],
          };
        }
        return null;
      },
    },
    user: {
      findUnique: async ({ where }) => ({ id: where.id, emailNormalized: `${where.id}@seaf.mt.gov.br`, name: 'User' }),
    },
    emailDelivery: {
      upsert: async () => ({ status: 'PENDING' }),
      update: async () => ({}),
    },
    _getNotifications: () => notifications,
  };
};

describe('Validação dos eventos de ciclo de vida e notificações', () => {
  it('avisa apenas os gestores autorizados sobre a carga e deduplica reprocessamentos', async () => {
    const prisma = makePrismaMock();
    prisma.teamManager = { findMany: async ({ where }) => {
      assert.equal(where.teamId, 'team-01');
      assert.equal(where.endedAt, null);
      assert.deepEqual(where.user, { isActive: true, deletedAt: null, role: { code: 'MANAGER' } });
      return [{ userId: 'manager-01' }, { userId: 'manager-01' }, { userId: 'manager-02' }];
    } };
    const service = createOutboxService({ emailSender: { send: async () => assert.fail('Alerta é somente interno') } });
    const event = {
      id: 'evento-carga', eventType: 'TASK_ASSIGNEE_OVERLOADED',
      payloadJson: { teamId: 'team-01', taskId: 'task-01', userId: 'tecnico' },
    };
    await service.processEvent(prisma, event);
    await service.processEvent(prisma, event);
    const notifications = await prisma.notification.findMany();
    assert.deepEqual(notifications.map(({ userId }) => userId).sort(), ['manager-01', 'manager-02']);
    assert.ok(notifications.every(({ entityId }) => entityId === 'task-01'));
  });

  const dummyEmailSender = {
    testMode: true,
    send: async () => ({ status: 'SENT', sentAt: new Date() }),
  };

  it('entrega avisos internos de diligências vencidas e descarta eventos obsoletos', async () => {
    const prisma = makePrismaMock();
    const dueAt = new Date('2026-01-01T13:00:00Z');
    const record = {
      taskId: 'task-1', cycleId: 'cycle-1', dueAt, status: 'SENT',
      task: { deletedAt: null, currentCycleId: 'cycle-1', teamId: 'team-1',
        currentCycle: { assignments: [{ userId: 'tech-1' }] } },
    };
    prisma.taskDiligence = { findUnique: async () => record };
    prisma.teamManager = { findMany: async ({ where }) => {
      assert.equal(where.teamId, 'team-1');
      assert.equal(where.endedAt, null);
      return [{ userId: 'manager-1' }, { userId: 'manager-1' }];
    } };
    const service = createOutboxService({ emailSender: { send: async () => assert.fail('Aviso deve ser interno') } });
    const payloadJson = { taskId: 'task-1', diligenceId: 'diligence-1', dueAt: dueAt.toISOString() };
    for (const [id, eventType] of [['intermediate', 'DILIGENCE_INTERMEDIATE_OVERDUE'], ['last', 'DILIGENCE_LAST_OVERDUE']]) {
      const event = { id, eventType, payloadJson };
      await service.processEvent(prisma, event);
      await service.processEvent(prisma, event);
      record.status = 'CLOSED_UNMET';
      await service.processEvent(prisma, { ...event, id: id + '-stale' });
      record.status = 'SENT';
      await service.processEvent(prisma, { ...event, id: id + '-rescheduled',
        payloadJson: { ...payloadJson, dueAt: '2026-01-01T12:00:00Z' } });
    }
    const notes = prisma._getNotifications();
    assert.equal(notes.length, 4);
    assert.deepEqual(notes.filter(({ type }) => type === 'DILIGENCE_LAST_OVERDUE')
      .map(({ userId }) => userId).sort(), ['manager-1', 'tech-1']);
    assert.ok(notes.every(({ entityId }) => entityId === 'task-1'));
  });

  it('1. TASK_ASSIGNED: notifica o técnico atribuído', async () => {
    const prisma = makePrismaMock();
    const service = createOutboxService({ emailSender: dummyEmailSender });

    await service.processEvent(prisma, {
      id: 'event-1',
      eventType: 'TASK_ASSIGNED',
      payloadJson: { taskId: 'task-1', assignmentId: 'asg-10', publicNumber: '101' },
    });

    const notifs = prisma._getNotifications();
    const techNotif = notifs.find((n) => n.userId === 'tech-1');
    assert.ok(techNotif, 'Técnico deve receber notificação de atribuição');
    assert.match(techNotif.title, /Nova atribuição/);
    assert.equal(techNotif.entityId, 'task-1');
  });

  it('2. ASSIGNMENT_ACCEPTED: notifica aceite de atribuição', async () => {
    const prisma = makePrismaMock();
    const service = createOutboxService({ emailSender: dummyEmailSender });

    await service.processEvent(prisma, {
      id: 'event-2',
      eventType: 'ASSIGNMENT_ACCEPTED',
      payloadJson: { taskId: 'task-1', assignmentId: 'asg-10', userId: 'tech-1', publicNumber: '101' },
    });

    const notifs = prisma._getNotifications();
    const notif = notifs.find((n) => n.userId === 'tech-1');
    assert.ok(notif, 'Notificação de aceite gerada');
    assert.match(notif.title, /Atribuição aceita/);
  });

  it('3. RETURN_REQUESTED: notifica técnico solicitante, criador e gestores da equipe', async () => {
    const prisma = makePrismaMock();
    const service = createOutboxService({ emailSender: dummyEmailSender });

    await service.processEvent(prisma, {
      id: 'event-3',
      eventType: 'RETURN_REQUESTED',
      payloadJson: { taskId: 'task-1', requestId: 'req-return-1', publicNumber: '101' },
    });

    const notifs = prisma._getNotifications();
    assert.ok(notifs.some((n) => n.userId === 'manager-1'), 'Gestor da equipe deve receber a solicitação de devolução');
    assert.ok(notifs.some((n) => n.userId === 'creator-1'), 'Criador da tarefa deve receber a solicitação de devolução');
  });

  it('4. RETURN_APPROVED: notifica técnico e quem decidiu', async () => {
    const prisma = makePrismaMock();
    const service = createOutboxService({ emailSender: dummyEmailSender });

    await service.processEvent(prisma, {
      id: 'event-4',
      eventType: 'RETURN_APPROVED',
      payloadJson: { taskId: 'task-1', requestId: 'req-return-decided', publicNumber: '101' },
    });

    const notifs = prisma._getNotifications();
    assert.ok(notifs.some((n) => n.userId === 'tech-1'), 'Técnico recebe notificação de devolução aprovada');
    const notif = notifs.find((n) => n.userId === 'tech-1');
    assert.match(notif.title, /Devolução de tarefa aprovada/);
  });

  it('5. TASK_COMPLETED: notifica criador e gestores da conclusão', async () => {
    const prisma = makePrismaMock();
    const service = createOutboxService({ emailSender: dummyEmailSender });

    await service.processEvent(prisma, {
      id: 'event-5',
      eventType: 'TASK_COMPLETED',
      payloadJson: { taskId: 'task-1', cycleId: 'cycle-100', publicNumber: '101' },
    });

    const notifs = prisma._getNotifications();
    assert.ok(notifs.some((n) => n.userId === 'creator-1'), 'Criador deve ser notificado da conclusão');
    assert.ok(notifs.some((n) => n.userId === 'manager-1'), 'Gestor deve ser notificado da conclusão');
  });

  it('6. TASK_REOPENED: notifica criador, gestor e técnico anterior da reabertura', async () => {
    const prisma = makePrismaMock();
    const service = createOutboxService({ emailSender: dummyEmailSender });

    await service.processEvent(prisma, {
      id: 'event-6',
      eventType: 'TASK_REOPENED',
      payloadJson: { taskId: 'task-1', cycleId: 'cycle-reopened', previousCycleId: 'cycle-prev', publicNumber: '101' },
    });

    const notifs = prisma._getNotifications();
    assert.ok(notifs.some((n) => n.userId === 'creator-1'), 'Criador notificado da reabertura');
    assert.ok(notifs.some((n) => n.userId === 'manager-1'), 'Gestor notificado da reabertura');
    assert.ok(notifs.some((n) => n.userId === 'tech-prev'), 'Técnico anterior notificado da reabertura');
  });
});
