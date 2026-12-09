import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import {
  loadM22Plan, minimumM22Grants, reviewM22Approval, validateM22Statements, verifyM22Grants,
} from '../../../scripts/hml-migration-m22-diligences.mjs';
import { hash } from '../../../scripts/hml-migration-policy.mjs';

test('M22-3307-1.0.3 plan pins 9 qualified SQL statements, non-destructive DDL, and 21 baseline migrations', () => {
  const plan = loadM22Plan();
  assert.equal(plan.executorVersion, 'M22-3307-1.0.3');
  assert.equal(plan.baselineMigrations.length, 21);
  assert.equal(plan.migration.name, '20261207150000_universal_diligence_rule_sets');

  const sqlPath = new URL('../../../backend/prisma/hml-candidates/20261207150000_universal_diligence_rule_sets/migration.sql', import.meta.url);
  assert.equal(plan.sqlSha256, hash(readFileSync(sqlPath)));
  assert.equal(plan.migration.statements.length, 9);
  assert.ok(plan.migration.statements.some((s) => /\bDROP INDEX\b/i.test(s) && /\bADD UNIQUE INDEX\b/i.test(s)));
  assert.ok(plan.migration.statements.some((s) => /\bADD CONSTRAINT\b/i.test(s)));
  assert.equal(plan.executorSha256.length, 64);
  assert.equal(plan.manifestSha256.length, 64);
});

test('validateM22Statements rejects destructive table/column drops and unauthorized statements', () => {
  assert.throws(() => validateM22Statements('DROP TABLE `task_process_bindings`;'), /DDL_DESTRUTIVO_PROIBIDO/);
  assert.throws(() => validateM22Statements('ALTER TABLE `task_diligences` DROP COLUMN `ruleVersionId`;'), /DDL_DESTRUTIVO_PROIBIDO/);
  assert.throws(() => validateM22Statements('ALTER TABLE `users` ADD COLUMN `x` INT;'), /INSTRUCOES_M22/);
});

test('minimumM22Grants and verifyM22Grants enforce MariaDB 10.11.16 least-privilege TLS grants', () => {
  const grants = minimumM22Grants('seaf_gestao_hml_test');
  assert.ok(grants.includes('CREATE,INSERT,SELECT ON seaf_gestao_hml_test.diligence_rule_sets'));
  assert.ok(grants.includes('ALTER,CREATE,INSERT,SELECT ON seaf_gestao_hml_test.diligence_rule_steps'));
  assert.ok(grants.includes('ALTER,INDEX,SELECT ON seaf_gestao_hml_test.task_diligences'));
  assert.ok(grants.includes('ALTER,SELECT ON seaf_gestao_hml_test.task_cycles'));
  const escaped = 'seaf\\_gestao\\_hml\\_test';
  assert.ok(grants.every((entry) => entry.includes('seaf_gestao_hml_test') || entry.includes(escaped)));

  const mockShowGrants = [
    { g: "GRANT USAGE ON *.* TO `seaf_hml_ddl_test`@`127.0.0.1` IDENTIFIED BY PASSWORD '*x' REQUIRE SSL" },
    { g: "GRANT SELECT, REFERENCES, TRIGGER ON `seaf\\_gestao\\_hml\\_test`.* TO `seaf_hml_ddl_test`@`127.0.0.1`" },
    { g: "GRANT INSERT, UPDATE ON `seaf_gestao_hml_test`.`_prisma_migrations` TO `seaf_hml_ddl_test`@`127.0.0.1`" },
    { g: "GRANT SELECT, INSERT, CREATE ON `seaf_gestao_hml_test`.`diligence_rule_sets` TO `seaf_hml_ddl_test`@`127.0.0.1`" },
    { g: "GRANT SELECT, INSERT, CREATE, ALTER ON `seaf_gestao_hml_test`.`diligence_rule_steps` TO `seaf_hml_ddl_test`@`127.0.0.1`" },
    { g: "GRANT SELECT, ALTER ON `seaf_gestao_hml_test`.`task_cycles` TO `seaf_hml_ddl_test`@`127.0.0.1`" },
    { g: "GRANT SELECT, INDEX, ALTER ON `seaf_gestao_hml_test`.`task_diligences` TO `seaf_hml_ddl_test`@`127.0.0.1`" },
  ];
  assert.doesNotThrow(() => verifyM22Grants(mockShowGrants, 'seaf_gestao_hml_test', grants));
});

test('reviewM22Approval validates S07 B-1.2.1 style approval record and rejects tampering or >8h window', () => {
  const plan = loadM22Plan();
  const caSha256 = 'a'.repeat(64);
  const now = Date.parse('2026-12-07T18:00:00.000Z');
  const validRecord = {
    executorVersion: plan.executorVersion,
    executorSha256: plan.executorSha256,
    manifestVersion: plan.manifestVersion,
    manifestSha256: plan.manifestSha256,
    sqlSha256: plan.sqlSha256,
    caSha256,
    ticket: 'M22-TESTE-20261207-R1',
    status: 'aprovado',
    dba: { name: 'Nathan', decision: 'aprovado', reference: 'Aceite S07' },
    operation: { name: 'Nathan', decision: 'aprovado', reference: 'Aceite S07' },
    operator: 'Nathan',
    from: '2026-12-07T17:00:00.000Z',
    until: '2026-12-08T01:00:00.000Z',
    tlsEvidence: 'TLSv1.3',
    recovery: 'Backup validado',
    revocation: 'Revogação + ACCOUNT LOCK',
    quiescenceEvidence: '0 sessões',
    targets: {
      seaf_gestao_hml_test: {
        account: 'seaf_hml_ddl_test',
        modes: ['Diagnosticar', 'Aplicar', 'Verificar'],
        fromMigrations: 21,
        toMigrations: 22,
        initialStructure: plan.expectedBaselineStructure,
        triggersSha256: plan.expectedTriggers,
        backupFile: 'm22-test-pre-migracao.sql',
        backupSha256: 'b'.repeat(64),
        grants: minimumM22Grants('seaf_gestao_hml_test'),
      },
    },
  };

  const approved = reviewM22Approval(validRecord, plan, 'seaf_gestao_hml_test', 'Aplicar', caSha256, now);
  assert.equal(approved.ticket, 'M22-TESTE-20261207-R1');

  assert.throws(
    () => reviewM22Approval({ ...validRecord, until: '2026-12-08T03:00:00.000Z' }, plan, 'seaf_gestao_hml_test', 'Aplicar', caSha256, now),
    /JANELA/,
  );
  assert.throws(
    () => reviewM22Approval({ ...validRecord, sqlSha256: '0'.repeat(64) }, plan, 'seaf_gestao_hml_test', 'Aplicar', caSha256, now),
    /APROVACAO_PENDENTE/,
  );
});
