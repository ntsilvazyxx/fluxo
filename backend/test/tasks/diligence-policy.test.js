import assert from 'node:assert/strict';
import test from 'node:test';
import { nextDiligenceState, nextDiligenceStep } from '../../src/modules/diligences/diligence.policy.js';

const now = new Date('2026-12-04T12:00:00Z');
const dueAt = new Date('2026-12-08T12:00:00Z');
const steps = [7, 5, 3].map((days, index) => ({ position: index + 1, days, unit: 'BUSINESS_DAYS' }));

test('sequência suporta qualquer quantidade e não libera a posição já consumida', () => {
  for (const size of [1, 2, 3]) {
    const sequence = steps.slice(0, size);
    for (let sent = 0; sent < size; sent++) {
      assert.equal(nextDiligenceStep(sequence, sent, false).days, steps[sent].days);
    }
    assert.throws(() => nextDiligenceStep(sequence, size, false), { status: 409 });
  }
  assert.throws(() => nextDiligenceStep(steps, 0, true), { status: 409 });
  const alternative = [{ position: 1, days: 2, unit: 'CALENDAR_DAYS' }];
  assert.equal(nextDiligenceStep(alternative, 0, false), alternative[0]);
  assert.throws(() => nextDiligenceStep(alternative, 1, false), { status: 409 });
});

test('envio, recebimento, resposta antecipada e encerramento possuem transições distintas', () => {
  const clock = { dueAt, now };
  assert.equal(nextDiligenceState('DRAFT', 'SEND', clock), 'SENT');
  assert.equal(nextDiligenceState('SENT', 'RECEIVE', clock), 'WAITING_RESPONSE');
  assert.equal(nextDiligenceState('WAITING_RESPONSE', 'RESPOND', clock), 'RESPONSE_RECORDED');
  assert.equal(nextDiligenceState('RESPONSE_RECORDED', 'CLOSE_MET', clock), 'CLOSED_MET');
  assert.equal(nextDiligenceState('RESPONSE_RECORDED', 'CLOSE_UNMET', clock), 'CLOSED_UNMET');
  assert.throws(() => nextDiligenceState('SENT', 'CLOSE_UNMET', clock), { status: 409 });
  assert.equal(nextDiligenceState('SENT', 'CLOSE_UNMET', { dueAt, now: dueAt }), 'CLOSED_UNMET');
  assert.equal(nextDiligenceState('WAITING_RESPONSE', 'CANCEL', clock), 'CANCELLED');
  assert.throws(() => nextDiligenceState('CANCELLED', 'RESPOND', clock), { status: 409 });
});
