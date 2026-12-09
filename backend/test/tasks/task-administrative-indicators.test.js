import assert from 'node:assert/strict';
import test from 'node:test';
import { administrativeIndicators } from '../../src/modules/tasks/task-administrative-indicators.js';

test('Kanban preserva deliberação pendente e distingue a suspensão da última diligência', async () => {
  const tasks = ['intermediate', 'last', 'answered'].map((currentCycleId) => ({ currentCycleId }));
  const dueAt = new Date('2026-01-01T00:00:00Z');
  const diligence = (cycleId, ordinal, status = 'SENT') => ({
    cycleId, ordinal, status, dueAt, suspendFrom: dueAt, suspendUntil: null,
    ruleVersion: { timeoutPolicy: 'RESUME_ON_CLOSE', _count: { steps: 3 } },
  });
  const prisma = {
    $queryRaw: async () => [{ name: 'task_deliberations' }, { name: 'task_diligences' }],
    taskDeliberation: { findMany: async ({ where }) => {
      assert.deepEqual(where.cycleId.in, ['intermediate', 'last', 'answered']);
      return [{ cycleId: 'intermediate' }];
    } },
    taskDiligence: { findMany: async () => [
      diligence('intermediate', 1), diligence('last', 3), {
        ...diligence('answered', 2, 'RESPONSE_RECORDED'), suspendUntil: dueAt,
      },
    ] },
  };
  const indicators = await administrativeIndicators(prisma, tasks);
  assert.equal(indicators.get('intermediate').deliberationPending, true);
  assert.deepEqual(indicators.get('intermediate').diligence, {
    ordinal: 1, max: 3, overdue: true, pendingClose: true, suspended: true, dueAt,
  });
  assert.equal(indicators.get('last').diligence.suspended, false);
  assert.equal(indicators.get('last').diligence.overdue, true);
  assert.equal(indicators.get('answered').diligence.overdue, false);
  assert.equal(indicators.get('answered').diligence.pendingClose, true);
});
