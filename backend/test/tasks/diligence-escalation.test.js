import assert from 'node:assert/strict';
import test from 'node:test';
import { createReminderScheduler } from '../../src/modules/outbox/outbox.scheduler.js';

test('escalonamento distingue diligência intermediária da última diligência vencida', async () => {
  const created = [];
  const existing = new Set();
  const prisma = {
    $queryRaw: async () => [{ name: 'task_diligences' }],
    taskDiligence: {
      findMany: async () => [
        {
          id: 'intermediate', taskId: 'task-1', cycleId: 'cycle-1', ordinal: 1,
          dueAt: new Date(Date.now() - 86400000), status: 'SENT',
          ruleVersion: { timeoutPolicy: 'RESUME_ON_CLOSE', steps: [{ id: '1' }, { id: '2' }] },
        },
        {
          id: 'last', taskId: 'task-2', cycleId: 'cycle-2', ordinal: 2,
          dueAt: new Date(Date.now() - 86400000), status: 'WAITING_RESPONSE',
          ruleVersion: { timeoutPolicy: 'RESUME_AT_DEADLINE', steps: [{ id: '1' }, { id: '2' }] },
        },
      ],
    },
    outboxEvent: {
      findUnique: async ({ where }) => existing.has(where.dedupeKey) ? { id: 'existing' } : null,
      create: async ({ data }) => {
        existing.add(data.dedupeKey);
        created.push(data);
        return data;
      },
    },
  };
  const scheduler = createReminderScheduler({ prisma });
  const result = await scheduler.scheduleDiligenceReminders();
  assert.equal(result.length, 2);
  assert.equal(created.find((item) => item.payloadJson.diligenceId === 'intermediate').eventType,
    'DILIGENCE_INTERMEDIATE_OVERDUE');
  assert.equal(created.find((item) => item.payloadJson.diligenceId === 'last').eventType,
    'DILIGENCE_LAST_OVERDUE');
  const repeated = await scheduler.scheduleDiligenceReminders();
  assert.equal(repeated.length, 0);
});
