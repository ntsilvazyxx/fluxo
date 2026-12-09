import assert from 'node:assert/strict';
import test from 'node:test';
import { createTaskService } from '../../src/modules/tasks/task.service.js';
import { taskLinksWriteSchema } from '../../src/modules/tasks/task.schemas.js';

const id = '315ccf29-8d73-4379-a10f-d7387d01a19e';

test('links de tarefa aceitam HTTP(S) e recusam protocolos, credenciais e formas ambíguas', () => {
  const schema = taskLinksWriteSchema('POST');
  for (const url of ['https://exemplo.org/protocolo', 'http://exemplo.org/pasta?q=1#abc']) {
    assert.equal(schema.safeParse({ params: { id }, body: { url } }).success, true);
  }
  for (const url of ['javascript:alert(1)', 'file:///C:/teste', '//exemplo.org', 'https:exemplo.org',
    'https://login:senha@exemplo.org', 'https:// exempio.org', 'https://exemplo.org\\a']) {
    assert.equal(schema.safeParse({ params: { id }, body: { url } }).success, false, url);
  }
});

test('contagem considera apenas atribuições do ciclo corrente e alerta a partir de seis', async () => {
  const prisma = {
    teamManager: { findFirst: async () => ({ id }) },
    team: { findFirst: async () => ({ id }) },
    user: { findMany: async ({ where }) => {
      assert.equal(where.isActive, true);
      assert.equal(where.OR[0].memberships.some.teamId, id);
      return [{ id: 'cinco' }, { id: 'seis' }, { id: 'zero' }];
    } },
    taskAssignment: { groupBy: async ({ where }) => {
      assert.equal(where.endedAt, null);
      assert.equal(where.cycle.closedAt, null);
      assert.deepEqual(where.cycle.status.in, ['AWAITING_ACCEPTANCE', 'IN_PROGRESS']);
      assert.deepEqual(where.cycle.currentForTask, { is: { deletedAt: null } });
      return [{ userId: 'cinco', _count: { _all: 5 } }, { userId: 'seis', _count: { _all: 6 } }];
    } },
  };
  const service = createTaskService({ prisma });
  const actor = { userId: 'gestor', roleCode: 'MANAGER' };
  const users = await service.eligibleAssignees(actor, id);
  assert.deepEqual(users.map(({ activeCount, overloaded }) => [activeCount, overloaded]), [[5, false], [6, true], [0, false]]);
  prisma.teamManager.findFirst = async () => null;
  await assert.rejects(service.eligibleAssignees(actor, id), { code: 'TASK_NOT_FOUND' });
});
