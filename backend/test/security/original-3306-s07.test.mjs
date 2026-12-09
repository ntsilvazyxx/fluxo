import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EXPECTED_AFTER_TRIGGERS,
  EXPECTED_BEFORE_TRIGGERS,
  EXPECTED_CA_SHA256,
  EXPECTED_STRUCTURE,
  EXPECTED_TRIGGER_SQL_SHA256,
  planOriginalAuditRepair,
  reviewOriginalAuditApproval,
  runOriginalAuditRepair,
} from '../../../scripts/original-audit-repair-3306.mjs';
import {
  DDL_ACCOUNT,
  FORBIDDEN_DATABASES,
  planTestV21Provision,
  reviewTestV21Approval,
  RUNTIME_ACCOUNT,
  runTestV21Provision,
  TARGET_TEST_DATABASE,
} from '../../../scripts/original-test-v21-provision-3306.mjs';

test('FASE 3 S07 (original-audit-repair-3306): valida offline 21 migracoes, SQL exato da baseline e recusa sem aceite', async () => {
  const plan = planOriginalAuditRepair();
  assert.equal(plan.context.database, 'seaf_gestao_functional');
  assert.equal(plan.context.port, 3306);
  assert.equal(plan.context.serverId, 1);
  assert.equal(plan.context.migrationsCount, 21);
  assert.equal(plan.context.triggerSqlSha256, EXPECTED_TRIGGER_SQL_SHA256);
  assert.equal(plan.context.caSha256, EXPECTED_CA_SHA256);
  assert.equal(plan.context.structure, EXPECTED_STRUCTURE);
  assert.equal(plan.context.beforeTriggers, EXPECTED_BEFORE_TRIGGERS);
  assert.equal(plan.context.afterTriggers, EXPECTED_AFTER_TRIGGERS);
  assert.equal(plan.migrations.files.some((m) => m.name.includes('restore_audit_update_guard')), false);

  assert.throws(() => reviewOriginalAuditApproval({ status: 'pendente' }, plan), { code: 'APROVACAO_PENDENTE' });
  await assert.rejects(
    () => runOriginalAuditRepair('Aplicar', { SEAF_3306_AUDIT_APPROVAL_FILE: 'C:\\inexistente\\nao-aprovado.json' }),
    { code: 'ARQUIVO_INVALIDO' },
  );
});

test('FASE 4 S07 (original-test-v21-provision-3306): valida isolamento, 21 migracoes, conta dedicada (nao root) e recusa sem aceite', async () => {
  const plan = planTestV21Provision();
  assert.equal(plan.context.database, TARGET_TEST_DATABASE);
  assert.equal(FORBIDDEN_DATABASES.includes(TARGET_TEST_DATABASE), false);
  assert.equal(plan.context.migrationsCount, 21);
  assert.notEqual(DDL_ACCOUNT, 'root');
  assert.notEqual(RUNTIME_ACCOUNT, 'root');
  assert.equal(plan.context.expectedStructure, EXPECTED_STRUCTURE);
  assert.equal(plan.context.expectedTriggers, EXPECTED_AFTER_TRIGGERS);

  assert.throws(() => reviewTestV21Approval({ status: 'pendente' }, plan), { code: 'APROVACAO_PENDENTE' });
  await assert.rejects(
    () => runTestV21Provision('Aplicar', { SEAF_3306_TEST_V21_APPROVAL_FILE: 'C:\\inexistente\\nao-aprovado.json' }),
    { code: 'APROVACAO_AUSENTE' },
  );
});
