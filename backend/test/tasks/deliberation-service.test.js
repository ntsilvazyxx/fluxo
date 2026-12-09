import assert from 'node:assert/strict';
import test from 'node:test';
import { createDeliberationService } from '../../src/modules/deliberations/deliberation.service.js';

const task = { id: 'task', currentCycleId: 'cycle', teamId: 'team', createdById: 'manager', parentCycleId: null };
const date = new Date('2026-12-04T15:00:00Z');

function setup() {
  const records = [];
  const events = [];
  const fileLinks = [];
  const outbox = [];
  const audit = [];
  const cycle = { id: 'cycle', version: 2, status: 'IN_PROGRESS', closedAt: null, assignments: [{ userId: 'tech' }], executionDeadlineAt: date };
  const tx = {
    $queryRaw: async () => [{ count: 3 }],
    idempotencyKey: { create: async () => {}, update: async () => {} },
    task: { findFirst: async ({ where }) => where.id === task.id ? task : null },
    taskCycle: { findUniqueOrThrow: async () => cycle },
    user: { findFirst: async ({ where }) => ['manager', 'secretary'].includes(where.id) ? { id: where.id } : null },
    taskDeliberation: {
      create: async ({ data }) => { records.push({ ...data }); return { ...data }; },
      findFirst: async ({ where }) => records.find((entry) => entry.id === where.id),
      update: async ({ where, data }) => Object.assign(records.find((entry) => entry.id === where.id),data),
    },
    taskDeliberationEvent: {
      count: async ({ where }) => events.filter((entry) => entry.deliberationId === where.deliberationId).length,
      create: async ({ data }) => { events.push(data); },
    },
    taskDeliberationAttachment: { createMany: async ({ data }) => { fileLinks.push(...data); } },
    auditEvent: { create: async ({ data }) => { audit.push(data); } },
    outboxEvent: { create: async ({ data }) => { outbox.push(data); } },
  };
  const service = createDeliberationService({ $transaction: async (fn) => fn(tx) }, {
    claimExecution: async (_tx, _actor, _cycle, ids) => ids.map((id) => ({ id })),
  });
  const actor = (userId, roleCode) => ({ auth: { userId, roleCode }, correlationId: 'audit' });
  const action = (kind, req, params, input) => service.write(req, { taskId: task.id, ...params }, {
    expectedVersion: 2, reason: 'Fundamentação fictícia', stagedIds: [], ...input,
  }, kind, 'registro-' + kind);
  return { cycle, records, events, outbox, fileLinks, audit, action, actor };
}

test('encaminha com anexo, complementa e decide com eventos append-only e sem editar ciclo ou prazo', async () => {
  const state = setup();
  const tech = state.actor('tech','TECHNICIAN');
  const authority = state.actor('manager','MANAGER');
  const sent = await state.action('request', tech, {}, {
    authorityId: 'manager', description: 'Descrição sintética', stagedIds: ['attachment'],
  });
  assert.equal(sent.status, 201);
  const id = sent.body.id;
  await assert.rejects(state.action('decide', state.actor('admin','ADMIN_MASTER'), { id }, { decision: 'APPROVED' }), { status: 403 });
  await assert.rejects(state.action('decide', state.actor('secretary','SECRETARY'), { id }, { decision: 'APPROVED' }), { status: 403 });
  await state.action('decide', authority, { id }, { decision: 'NEEDS_COMPLEMENT' });
  await state.action('resubmit', tech, { id }, { description: 'Complementação sintética' });
  await state.action('decide', authority, { id }, { decision: 'APPROVED' });
  await assert.rejects(state.action('decide', authority, { id }, { decision: 'DENIED' }), { status: 409 });
  assert.deepEqual(state.events.map(({ kind, sequence }) => [kind, sequence]), [
    ['REQUESTED',1], ['NEEDS_COMPLEMENT',2], ['RESUBMITTED',3], ['APPROVED',4],
  ]);
  assert.deepEqual(state.fileLinks, [{ eventId: state.events[0].id, attachmentId: 'attachment' }]);
  assert.deepEqual(state.audit.map(({ action }) => action), [
    'DELIBERATION_REQUESTED', 'DELIBERATION_NEEDS_COMPLEMENT', 'DELIBERATION_RESUBMITTED', 'DELIBERATION_APPROVED',
  ]);
  assert.equal(new Set(state.outbox.map(({ dedupeKey }) => dedupeKey)).size, 4);
  assert.equal(state.cycle.status, 'IN_PROGRESS');
  assert.equal(state.cycle.executionDeadlineAt, date);
  assert.equal(state.cycle.version, 2);
});

test('registra indeferimento fundamentado sem expor uma tarefa fora do escopo', async () => {
  const state = setup();
  const tech = state.actor('tech', 'TECHNICIAN');
  const manager = state.actor('manager', 'MANAGER');
  const input = { authorityId: 'manager', description: 'Descrição sintética' };
  await assert.rejects(state.action('request', tech, { taskId: 'other-team-task' }, input), { status: 404 });
  assert.equal(state.audit.length, 0);
  const { body: { id } } = await state.action('request', tech, {}, input);
  const reason = 'Motivo sintético de indeferimento.';
  const result = await state.action('decide', manager, { id }, { decision: 'DENIED', reason });
  assert.equal(result.body.status, 'DENIED');
  assert.equal(state.events.at(-1).reason, reason);
  assert.equal(state.audit.at(-1).action, 'DELIBERATION_DENIED');
  assert.equal(state.audit.at(-1).afterJson.eventId, result.body.eventId);
  assert.equal(state.outbox.at(-1).payloadJson.recipientId, 'tech');
});
