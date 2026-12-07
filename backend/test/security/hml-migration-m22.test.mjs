import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { loadM22Plan, minimumM22Grants, validateM22Statements } from '../../../scripts/hml-migration-m22-diligences.mjs';
import { hash } from '../../../scripts/hml-migration-policy.mjs';

test('M22 diligence rule sets plan pins exact non-destructive SQL and 21 baseline migrations', () => {
  const plan = loadM22Plan();
  assert.equal(plan.baselineMigrations.length, 21);
  assert.equal(plan.migration.name, '20261207150000_universal_diligence_rule_sets');

  const sqlPath = new URL('../../../backend/prisma/hml-candidates/20261207150000_universal_diligence_rule_sets/migration.sql', import.meta.url);
  assert.equal(plan.sqlSha256, hash(readFileSync(sqlPath)));
  assert.ok(plan.migration.statements.length >= 6);
  assert.equal(plan.executorSha256.length, 64);
  assert.equal(plan.manifestSha256.length, 64);
});

test('validateM22Statements rejects destructive table or column drops', () => {
  assert.throws(() => validateM22Statements('DROP TABLE `task_process_bindings`;'), /DDL_DESTRUTIVO_PROIBIDO/);
  assert.throws(() => validateM22Statements('ALTER TABLE `task_diligences` DROP COLUMN `ruleVersionId`;'), /DDL_DESTRUTIVO_PROIBIDO/);
});

test('minimumM22Grants scopes least-privilege DDL to target HML database only', () => {
  const grants = minimumM22Grants('seaf_gestao_hml_test');
  assert.ok(grants.includes('CREATE,INSERT,SELECT ON seaf_gestao_hml_test.diligence_rule_sets'));
  assert.ok(grants.includes('CREATE,INSERT,SELECT ON seaf_gestao_hml_test.diligence_rule_steps'));
  const escaped = 'seaf\\_gestao\\_hml\\_test';
  assert.ok(grants.every((entry) => entry.includes('seaf_gestao_hml_test') || entry.includes(escaped)));
});
