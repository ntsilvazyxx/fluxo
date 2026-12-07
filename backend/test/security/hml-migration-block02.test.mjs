import assert from 'node:assert/strict';
import test from 'node:test';
import { HML_DB_DIRECTORY } from '../../src/config/hml.js';
import { resolveApprovedPlanForVersion } from '../../src/infrastructure/database/hml-schema-versioned.js';
import {
  BLOCK02_CLONE_REPAIR_NAME,
  loadBlock02PermanentPlan,
  minimumBlock02Grants,
  reviewBlock02Approval,
  runBlock02Batch,
  verifyBlock02Grants,
} from '../../../scripts/hml-migration-block02.mjs';
import { hash } from '../../../scripts/hml-migration-policy.mjs';

const plan = loadBlock02PermanentPlan();
const db = 'seaf_gestao_hml_test';
const mainDb = 'seaf_gestao_hml';
const baseRows = plan.files.slice(0, 15).map((file) => ({
  migration_name: file.name,
  checksum: file.sha256,
  finished_at: new Date(),
  rolled_back_at: null,
  applied_steps_count: file.statements.length,
}));

function buildShowGrantsRows(database, account, pending) {
  const user = `'${account}'@'127.0.0.1'`;
  const createTables = [...new Set(pending.flatMap((m) => m.createTables))].sort();
  const lines = [
    `GRANT USAGE ON *.* TO ${user} REQUIRE SSL`,
    `GRANT SELECT, REFERENCES, TRIGGER ON \`${database.replaceAll('_', '\\_')}\`.* TO ${user}`,
    `GRANT INSERT, UPDATE ON \`${database}\`.\`_prisma_migrations\` TO ${user}`,
    ...createTables.map((table) => `GRANT CREATE ON \`${database}\`.\`${table}\` TO ${user}`),
  ];
  return lines.map((Grant) => ({ Grant }));
}

function makeApprovalRecord(now = Date.parse('2026-12-07T14:00:00Z')) {
  return {
    ...plan.context,
    status: 'aprovado',
    ticket: 'BLOCO02-TESTE-20261207',
    dba: { decision: 'aprovado', name: 'Nathan', reference: 'Aceite técnico fixture' },
    operation: { decision: 'aprovado', name: 'Nathan', reference: 'Aceite operacional fixture' },
    operator: 'Nathan',
    tlsEvidence: 'TLSv1.3 fixture',
    recovery: 'Backup fixture',
    revocation: 'Revogação fixture',
    quiescenceEvidence: 'Quiescência fixture',
    from: new Date(now - 1000).toISOString(),
    until: new Date(now + 4 * 3600_000).toISOString(),
    targets: {
      [db]: {
        account: 'seaf_hml_ddl_test',
        modes: ['Diagnosticar', 'Aplicar', 'Verificar'],
        fromMigrations: 15,
        toMigrations: 21,
        initialStructure: plan.baseline.structureSha256,
        finalStructure: plan.expectedStructure,
        triggersSha256: plan.expectedTriggers,
        backupFile: 'bloco02-test-pre-migracao.sql',
        backupSha256: 'a'.repeat(64),
        grants: minimumBlock02Grants(db, plan.pending),
      },
      [mainDb]: {
        account: 'seaf_hml_ddl_app',
        modes: ['Diagnosticar', 'Aplicar', 'Verificar'],
        fromMigrations: 15,
        toMigrations: 21,
        initialStructure: plan.baseline.structureSha256,
        finalStructure: plan.expectedStructure,
        triggersSha256: plan.expectedTriggers,
        backupFile: 'bloco02-main-pre-migracao.sql',
        backupSha256: 'b'.repeat(64),
        grants: minimumBlock02Grants(mainDb, plan.pending),
      },
    },
  };
}

test('B-1.2.0 preserva as 15 migrações homologadas, carrega apenas as 6 do Bloco 02 e exclui a correção do clone', () => {
  assert.equal(plan.fromMigrations, 15);
  assert.equal(plan.toMigrations, 21);
  assert.equal(plan.pending.length, 6);
  assert.equal(plan.pending.reduce((sum, m) => sum + m.statements.length, 0), 14);
  assert.equal(plan.files.some(({ name }) => name === BLOCK02_CLONE_REPAIR_NAME), false);
  assert.equal(resolveApprovedPlanForVersion('B-1.1.0').files.length, 15);
  assert.equal(resolveApprovedPlanForVersion('BLOCO02-20261204').files.length, 21);
  assert.equal(resolveApprovedPlanForVersion('DESCONHECIDA'), null);
});

test('B-1.2.1 valida grants mínimos compatíveis com MariaDB 10.11 e rejeita excesso ou ausência de TLS', () => {
  const grants = minimumBlock02Grants(db, plan.pending);
  const rows = buildShowGrantsRows(db, 'seaf_hml_ddl_test', plan.pending);
  assert.doesNotThrow(() => verifyBlock02Grants(rows, db, grants, plan.pending));
  assert.throws(() => verifyBlock02Grants(rows.slice(1), db, grants, plan.pending), /PRIVILEGIOS_TLS/);
  assert.throws(() => verifyBlock02Grants([...rows, {
    Grant: "GRANT ALTER ON `seaf_gestao_hml_test`.`tasks` TO 'seaf_hml_ddl_test'@'127.0.0.1'",
  }], db, grants, plan.pending), /PRIVILEGIOS/);
  assert.throws(() => verifyBlock02Grants([...rows, {
    Grant: "GRANT DELETE ON `seaf_gestao_hml_test`.`tasks` TO 'seaf_hml_ddl_test'@'127.0.0.1'",
  }], db, grants, plan.pending), /PRIVILEGIOS/);
});

test('B-1.2.0 bloqueia aceite fora da janela, alvo divergente e banco principal sem aceite do teste', () => {
  const now = Date.parse('2026-12-07T14:00:00Z');
  const record = makeApprovalRecord(now);
  assert.doesNotThrow(() => reviewBlock02Approval(record, plan, db, 'Aplicar', undefined, now));
  assert.throws(() => reviewBlock02Approval(record, plan, db, 'Aplicar', undefined, now + 9 * 3600_000), /JANELA/);
  assert.throws(() => reviewBlock02Approval(record, plan, mainDb, 'Aplicar', undefined, now), /ACEITE_TESTE/);
  assert.throws(() => reviewBlock02Approval(record, plan, 'seaf_hml_ref_block02', 'Aplicar', undefined, now), /DESTINO/);
  assert.throws(() => reviewBlock02Approval({ ...record, manifestSha256: '0'.repeat(64) }, plan, db, 'Aplicar', undefined, now), /APROVACAO_PENDENTE/);
  const longWindow = { ...record, until: new Date(now + 10 * 3600_000).toISOString() };
  assert.throws(() => reviewBlock02Approval(longWindow, plan, db, 'Aplicar', undefined, now), /JANELA/);
});

function createBatchFixture({ failAtStatement = null } = {}) {
  const now = Date.parse('2026-12-07T14:00:00Z');
  const before = Array.from({ length: 7 }, () => []);
  const after = [[{ TABLE_NAME: 'task_administrative_manifestations' }], ...before.slice(1)];
  const initialStructure = hash(JSON.stringify(before));
  const finalStructure = hash(JSON.stringify(after));
  const triggerDef = { TRIGGER_NAME: 'trg_audit_events_append_only_update' };
  const triggersSha256 = hash(JSON.stringify([triggerDef]));
  const testPlan = {
    ...plan,
    baseline: { ...plan.baseline, structureSha256: initialStructure },
    expectedStructure: finalStructure,
    expectedTriggers: triggersSha256,
  };
  const record = makeApprovalRecord(now);
  record.targets[db].initialStructure = initialStructure;
  record.targets[db].finalStructure = finalStructure;
  record.targets[db].triggersSha256 = triggersSha256;
  const approval = reviewBlock02Approval(record, testPlan, db, 'Aplicar', undefined, now);

  const history = [...baseRows];
  const createdTables = new Set(['tasks', 'users']);
  const executed = [];
  const events = [];
  const grantRows = buildShowGrantsRows(db, 'seaf_hml_ddl_test', plan.pending);
  let statementCount = 0;

  const connection = {
    async query(sql, params) {
      if (sql.startsWith('SELECT DATABASE()')) {
        return [{
          db, principal: 'seaf_hml_ddl_test@127.0.0.1', port: 3307, instanceId: 330700,
          bindAddress: '127.0.0.1', dataDirectory: HML_DB_DIRECTORY, version: '10.11.16-MariaDB',
          binlog: 0, connectionId: 99,
        }];
      }
      if (sql.startsWith('SHOW SESSION')) return [{ Variable_name: 'Ssl_cipher', Value: 'TLS_AES_256_GCM_SHA384' }, { Variable_name: 'Ssl_version', Value: 'TLSv1.3' }];
      if (sql.startsWith('SELECT GET_LOCK')) return [{ acquired: 1 }];
      if (sql.startsWith('SELECT IS_USED_LOCK')) return [{ id: 99 }];
      if (sql.startsWith('SELECT RELEASE_LOCK')) { events.push({ state: 'released' }); return []; }
      if (sql === 'SHOW DATABASES') return [{ Database: db }];
      if (sql.startsWith('SHOW GRANTS')) return grantRows;
      if (sql.includes('FROM _prisma_migrations ORDER BY')) return history;
      if (sql.includes('FROM information_schema.SCHEMATA')) return [{ charset: 'utf8mb4', collation: 'utf8mb4_unicode_ci' }];
      if (sql.includes('FROM information_schema.TRIGGERS') && !sql.includes('tablesCount')) {
        return [{ ...triggerDef, DEFINER: 'seaf_hml_ddl_test@127.0.0.1' }];
      }
      if (sql.includes('tablesCount')) {
        return [{ tablesCount: 60, fks: 119, constraintsCount: 279, indexesCount: 236, triggersCount: 38 }];
      }
      if (sql.includes('TABLE_NAME AS name FROM information_schema.TABLES')) {
        return [...createdTables].map((name) => ({ name }));
      }
      if (sql.includes('FROM information_schema.TABLES')) {
        return (statementCount === 14 ? after : before)[0];
      }
      if (sql.includes('FROM information_schema.')) return [];
      if (sql.startsWith('INSERT INTO _prisma_migrations')) {
        history.push({ migration_name: params[1], checksum: params[2], applied_steps_count: 0 });
        return { affectedRows: 1 };
      }
      if (sql.startsWith('CREATE TABLE')) {
        statementCount += 1;
        executed.push(sql);
        if (failAtStatement === statementCount) throw new Error('Falha controlada de DDL');
        const table = /^CREATE TABLE `([a-z0-9_]+)`/i.exec(sql)[1];
        createdTables.add(table);
        return {};
      }
      if (sql.startsWith('UPDATE _prisma_migrations')) {
        Object.assign(history.at(-1), { finished_at: new Date(), applied_steps_count: params[0] });
        return { affectedRows: 1 };
      }
      throw new Error(`SQL não simulado: ${sql}`);
    },
  };

  return {
    history,
    executed,
    events,
    run: () => runBlock02Batch({ connection, plan: testPlan, approval, audit: (e) => events.push(e), clock: () => now }),
  };
}

test('B-1.2.0 aplica exclusivamente as 6 migrações (14 CREATE TABLE), preserva o prefixo de 15 e valida inventário final', async () => {
  const fixture = createBatchFixture();
  const result = await fixture.run();
  assert.equal(result.migrations, 21);
  assert.equal(fixture.executed.length, 14);
  assert.equal(fixture.history.length, 21);
  assert.deepEqual(fixture.history.slice(0, 15), baseRows);
  assert.equal(fixture.events.at(-1).state, 'released');
  await assert.rejects(fixture.run(), /ORIGEM/);
});

test('B-1.2.0 preserva histórico parcial e bloqueia repetição automática em caso de falha controlada', async () => {
  const fixture = createBatchFixture({ failAtStatement: 4 });
  await assert.rejects(fixture.run(), /Falha controlada de DDL/);
  assert.equal(fixture.history.length, 17);
  assert.equal(fixture.history.at(-1).finished_at, undefined);
  assert.equal(fixture.events.at(-1).state, 'released');
  await assert.rejects(fixture.run(), /HISTORICO/);
});
