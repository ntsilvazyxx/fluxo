import assert from 'node:assert/strict';
import test from 'node:test';
import { executeAuditRepair, planAuditRepair, probeAuditAppendOnly, reviewAuditApproval } from '../../../scripts/hml-audit-repair.mjs';

const now = Date.parse('2026-12-07T13:00:00Z');
const plan = planAuditRepair();
const acceptance = {
  ...plan.context,
  ticket: 'fixture-offline',
  status: 'aprovado',
  dba: { decision: 'aprovado', name: 'DBA', reference: 'Fixture' },
  operation: { decision: 'aprovado', name: 'Operação', reference: 'Fixture' },
  from: new Date(now - 1000).toISOString(),
  until: new Date(now + 1000).toISOString(),
  operator: 'Fixture',
  tlsEvidence: 'Fixture',
  recoveryEvidence: 'Fixture',
  revocationEvidence: 'Fixture',
  quiescenceEvidence: 'Fixture',
  sqlMode: 'STRICT_TRANS_TABLES',
  backupSha256: 'a'.repeat(64),
  grants: plan.grants,
};

test('planeja apenas o trigger original sobre as 21 migrações do clone', () => {
  assert.equal(plan.prefix.length, 21);
  assert.equal(plan.context.database, 'seaf_hml_ref_block02');
  assert.equal(plan.statements.length, 1);
  assert.match(plan.statements[0], /^CREATE TRIGGER `trg_audit_events_append_only_update`/);
  assert.throws(() => reviewAuditApproval({ ...acceptance, database: 'seaf_gestao_hml_test' }, plan, now), /APROVACAO_PENDENTE/);
  assert.throws(() => reviewAuditApproval({ ...acceptance, executorSha256: 'a'.repeat(64) }, plan, now), /APROVACAO_PENDENTE/);
  assert.throws(() => reviewAuditApproval({ ...acceptance, operation: null }, plan, now), /APROVACAO_PENDENTE/);
  assert.throws(() => reviewAuditApproval(acceptance, plan, now + 1000), /JANELA/);
});

test('um aceite fora da janela é barrado antes da conexão ou da escrita', async () => {
  const approval = reviewAuditApproval(acceptance, plan, now);
  const connection = { query: () => assert.fail('Não deveria acessar o banco') };
  await assert.rejects(executeAuditRepair(connection, plan, {}, () => {}, () => now), /APROVACAO_PENDENTE/);
  await assert.rejects(executeAuditRepair(connection, plan, approval, () => {}, () => now + 1000), /JANELA/);
});

test('a prova aceita INSERT, exige bloqueio de UPDATE e DELETE e confirma rollback', async () => {
  const fixture = (blockUpdate = true) => {
    let row;
    const operations = [];
    return {
      operations,
      beginTransaction: async () => { operations.push('START'); },
      rollback: async () => { operations.push('ROLLBACK'); row = undefined; },
      async query(sql, [id]) {
        if (sql.startsWith('SELECT COUNT')) return [{ n: row?.id === id ? 1 : 0 }];
        if (sql.startsWith('SELECT reason')) return [row];
        if (sql.startsWith('INSERT ')) {
          assert.equal(row, undefined);
          row = { id, reason: 'Prova descartavel' };
          operations.push('INSERT');
          return { affectedRows: 1 };
        }
        const verb = sql.split(' ')[0];
        assert.equal(row.id, id);
        operations.push(verb);
        if (!blockUpdate && verb === 'UPDATE') return { affectedRows: 1 };
        throw Object.assign(new Error('Audit events are append-only'), { sqlState: '45000' });
      },
    };
  };
  const protectedDb = fixture();
  assert.deepEqual(await probeAuditAppendOnly(protectedDb), {
    insertAccepted: true, updateBlocked: true, deleteBlocked: true, rollbackVerified: true,
  });
  assert.deepEqual(protectedDb.operations, ['START', 'INSERT', 'UPDATE', 'DELETE', 'ROLLBACK']);
  const unprotectedDb = fixture(false);
  await assert.rejects(probeAuditAppendOnly(unprotectedDb), /AUDITORIA_MUTAVEL/);
  assert.equal(unprotectedDb.operations.at(-1), 'ROLLBACK');
});
