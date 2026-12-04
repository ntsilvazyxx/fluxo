import assert from 'node:assert/strict';
import test from 'node:test';
import { assertDeliberationTransition, isAuthority } from '../../src/modules/deliberations/deliberation.policy.js';

test('deliberação admite decisão motivada em pendência e reenvio só após complementação', () => {
  for (const action of ['APPROVED', 'DENIED', 'NEEDS_COMPLEMENT']) {
    assert.equal(assertDeliberationTransition('PENDING', action), action);
  }
  assert.equal(assertDeliberationTransition('NEEDS_COMPLEMENT', 'RESUBMITTED'), 'PENDING');
  assert.throws(() => assertDeliberationTransition('APPROVED', 'DENIED'), { status: 409 });
  assert.throws(() => assertDeliberationTransition('PENDING', 'RESUBMITTED'), { status: 409 });
});

test('competência administrativa depende do papel e da equipe', () => {
  assert.equal(isAuthority({ roleCode: 'SECRETARY' }, false), true);
  assert.equal(isAuthority({ roleCode: 'MANAGER' }, true), true);
  for (const roleCode of ['ADMIN_MASTER', 'TECHNICIAN']) assert.equal(isAuthority({ roleCode }, true), false);
  assert.equal(isAuthority({ roleCode: 'MANAGER' }, false), false);
});
