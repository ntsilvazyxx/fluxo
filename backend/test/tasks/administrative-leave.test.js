import assert from 'node:assert/strict';
import test from 'node:test';
import { assertLeaveTransition, validateExceptionalRedistribution } from '../../src/modules/deadline/leave.policy.js';

test('afastamento exige retorno efetivo antes de nova operação de retorno', () => {
  assert.equal(assertLeaveTransition({ returnedAt: null }, 'RETURN'), true);
  assert.throws(() => assertLeaveTransition({ returnedAt: new Date() }, 'RETURN'), { status: 409 });
  assert.throws(() => assertLeaveTransition({ returnedAt: new Date() }, 'REASSIGN'), { status: 409 });
});

test('redistribuição excepcional exige hipótese, justificativa e autorização', () => {
  assert.equal(validateExceptionalRedistribution({
    risk: 'LEGAL_DEADLINE_RISK',
    reason: 'Prazo legal pode ser perdido durante o afastamento.',
    authorizationReference: 'Despacho AUT-2026-001',
  }), true);
  assert.throws(() => validateExceptionalRedistribution({
    risk: 'OTHER_AUTHORIZED',
    reason: '',
    authorizationReference: 'Despacho AUT-2026-001',
  }), { status: 422 });
  assert.throws(() => validateExceptionalRedistribution({
    risk: 'VALIDITY_TERM_RISK',
    reason: 'A vigência termina durante o afastamento.',
    authorizationReference: 'Despacho AUT-2026-002',
    restartDeadline: true,
  }), { status: 422 });
});
