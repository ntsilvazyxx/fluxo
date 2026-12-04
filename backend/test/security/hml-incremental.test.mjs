import assert from 'node:assert/strict';
import test from 'node:test';
import { loadIncrementalPlan, appliedPrefix } from '../../../scripts/hml-incremental-plan.mjs';
import { HML_DB_DIRECTORY } from '../../src/config/hml.js';
import { hash } from '../../../scripts/hml-migration-policy.mjs';
import { minimumGrants, reviewApproval, runIncrementalBatch, verifyIncrementalGrants } from '../../../scripts/hml-migration-incremental.mjs';

const plan = loadIncrementalPlan();
const db = 'seaf_gestao_hml_test';
const pending = plan.files.slice(plan.baseline.migrations);
const baseRows = plan.files.slice(0, plan.baseline.migrations).map((file) => ({
  migration_name: file.name, checksum: file.sha256, finished_at: new Date(), rolled_back_at: null,
  applied_steps_count: file.statements.length,
}));

test('B-1.1.0 mantém o plano inicial e seleciona somente a migration pendente', () => {
  assert.equal(appliedPrefix(baseRows, plan), 14);
  assert.equal(pending.length, 1);
  assert.deepEqual(pending[0].referenceTables, ['tasks']);
  assert.match(pending[0].statements[0], /^CREATE TABLE `task_links`/);
});

test('B-1.1.0 rejeita histórico alterado, fora de ordem, desconhecido ou parcial', () => {
  for (const patch of [
    { checksum: 'corrompido' }, { finished_at: null }, { rolled_back_at: new Date() },
    { migration_name: 'fora-do-manifesto' }, { applied_steps_count: 0 },
  ]) {
    assert.throws(() => appliedPrefix([{ ...baseRows[0], ...patch }, ...baseRows.slice(1)], plan), /HISTORICO/);
  }
  assert.throws(() => appliedPrefix(baseRows.slice(1), plan), /HISTORICO/);
  assert.throws(() => appliedPrefix([...baseRows].reverse(), plan), /HISTORICO/);
});

test('B-1.1.0 exige TLS e aceita somente o conjunto mínimo de grants', () => {
  const grants = minimumGrants(db, pending);
  const user = "'seaf_hml_ddl_test'@'127.0.0.1'";
  const rows = [
    `GRANT USAGE ON *.* TO ${user} REQUIRE SSL`,
    `GRANT SELECT, TRIGGER ON \`seaf\\_gestao\\_hml\\_test\`.* TO ${user}`,
    `GRANT CREATE ON \`${db}\`.\`task_links\` TO ${user}`,
    `GRANT INSERT, UPDATE ON \`${db}\`.\`_prisma_migrations\` TO ${user}`,
    `GRANT REFERENCES ON \`${db}\`.\`tasks\` TO ${user}`,
  ].map((Grant) => ({ Grant }));
  assert.doesNotThrow(() => verifyIncrementalGrants(rows, db, grants, pending));
  for (const invalid of [
    [...rows, { Grant: `GRANT REFERENCES ON *.* TO ${user}` }],
    [...rows, { Grant: `GRANT REFERENCES ON \`${db}\`.\`users\` TO ${user}` }],
    [...rows, { Grant: `GRANT SELECT ON \`seaf_gestao_hml\`.\`tasks\` TO ${user}` }],
    [...rows, { Grant: `GRANT UPDATE ON \`${db}\`.\`tasks\` TO ${user}` }],
    rows.slice(1),
  ]) {
    assert.throws(() => verifyIncrementalGrants(invalid, db, grants, pending), /PRIVILEGIOS/);
  }
});

function runnerFixture(failOnDdl) {
  const before = Array.from({ length: 7 }, () => []);
  const after = [[{ TABLE_NAME: 'task_links' }], ...before.slice(1)];
  const definition = { TRIGGER_NAME: 'trigger_fixture' };
  const base = { ...plan.baseline, structureSha256: hash(JSON.stringify(before)) };
  const candidate = { ...plan, baseline: base };
  const structures = { 14: base.structureSha256, 15: hash(JSON.stringify(after)) };
  const context = { version: 'B-1.1.0', manifestSha256: plan.manifestSha256 };
  const now = Date.parse('2026-12-03T04:00:00Z');
  const approval = reviewApproval({
    ...context, status: 'aprovado', ticket: 'fixture',
    dba: { decision: 'aprovado', name: 'fixture', reference: 'fixture' },
    operation: { decision: 'aprovado', name: 'fixture', reference: 'fixture' },
    operator: 'fixture', tlsEvidence: 'fixture', recovery: 'fixture', revocation: 'fixture',
    from: '2026-12-03T00:00:00Z', until: '2026-12-03T08:00:00Z',
    targets: { [db]: {
      account: 'seaf_hml_ddl_test', modes: ['Aplicar'], fromMigrations: 14,
      structures, triggersSha256: hash(JSON.stringify([definition])), grants: minimumGrants(db, pending),
    } },
  }, context, candidate, db, 'Aplicar', undefined, now);
  const history = [...baseRows];
  const executed = [];
  const events = [];
  const user = "'seaf_hml_ddl_test'@'127.0.0.1'";
  let changed = false;
  const connection = { query: async (sql, params) => {
    if (sql.startsWith('SELECT DATABASE()')) return [{
      db, principal: 'seaf_hml_ddl_test@127.0.0.1', port: 3307, instanceId: 330700,
      bindAddress: '127.0.0.1', dataDirectory: HML_DB_DIRECTORY, version: '10.11.16-MariaDB',
      binlog: 0, connectionId: 42,
    }];
    if (sql.startsWith('SHOW SESSION')) return [{ Variable_name: 'Ssl_cipher', Value: 'fixture' },
      { Variable_name: 'Ssl_version', Value: 'TLSv1.3' }];
    if (sql.startsWith('SELECT GET_LOCK')) return [{ acquired: 1 }];
    if (sql.startsWith('SELECT IS_USED_LOCK')) return [{ id: 42 }];
    if (sql.startsWith('SELECT RELEASE_LOCK')) { events.push({ state: 'released' }); return []; }
    if (sql === 'SHOW DATABASES') return [{ Database: db }];
    if (sql.startsWith('SHOW GRANTS')) return [
      `GRANT USAGE ON *.* TO ${user} REQUIRE SSL`,
      `GRANT SELECT, TRIGGER ON seaf\\_gestao\\_hml\\_test.* TO ${user}`,
      `GRANT CREATE ON ${db}.task_links TO ${user}`,
      `GRANT INSERT, UPDATE ON ${db}._prisma_migrations TO ${user}`,
      `GRANT REFERENCES ON ${db}.tasks TO ${user}`,
    ].map((Grant) => ({ Grant }));
    if (sql.includes('FROM _prisma_migrations ORDER BY')) return history;
    if (sql.includes('FROM information_schema.SCHEMATA')) return [{ charset: 'utf8mb4', collation: 'utf8mb4_unicode_ci' }];
    if (sql.includes('FROM information_schema.TRIGGERS')) return [{ ...definition, DEFINER: 'seaf_hml_ddl_test@127.0.0.1' }];
    if (sql.includes('FROM information_schema.TABLES')) return (changed ? after : before)[0];
    if (sql.includes('FROM information_schema.')) return [];
    if (sql.startsWith('INSERT INTO _prisma_migrations')) {
      history.push({ migration_name: params[1], checksum: params[2], applied_steps_count: 0 });
      return { affectedRows: 1 };
    }
    if (sql.startsWith('CREATE TABLE')) {
      executed.push(sql);
      if (failOnDdl) throw new Error('Falha controlada apenas na fixture');
      changed = true;
      return {};
    }
    if (sql.startsWith('UPDATE _prisma_migrations')) {
      Object.assign(history.at(-1), { finished_at: new Date(), applied_steps_count: params[0] });
      return { affectedRows: 1 };
    }
    throw new Error(sql);
  } };
  return { history, executed, events, run: () => runIncrementalBatch({
    connection, plan: candidate, approval, audit: (event) => events.push(event), clock: () => now,
  }) };
}

test('B-1.1.0 executa exclusivamente o incremento aprovado e conclui o histórico após verificar a estrutura', async () => {
  const fixture = runnerFixture(false);
  const result = await fixture.run();
  assert.equal(result.migrations, 15);
  assert.deepEqual(fixture.executed, pending[0].statements);
  assert.deepEqual(fixture.history.slice(0, 14), baseRows);
  assert.deepEqual(fixture.events.map(({ state }) => state), ['migration-start', 'statement-start', 'statement-ok', 'migration-ok', 'released']);
  await assert.rejects(fixture.run(), /ORIGEM/);
});

test('B-1.1.0 preserva histórico parcial e solta o lock diante de falha da instrução', async () => {
  const fixture = runnerFixture(true);
  await assert.rejects(fixture.run(), /Falha controlada/);
  assert.equal(fixture.history.at(-1).finished_at, undefined);
  assert.deepEqual(fixture.events.map(({ state }) => state), ['migration-start', 'statement-start', 'released']);
  await assert.rejects(fixture.run(), /HISTORICO/);
});

test('B-1.1.0 recusa versão sem autorização ou janela, assinatura estrutural ausente e banco principal sem aceite', () => {
  const context = { version: 'B-1.1.0', manifestSha256: plan.manifestSha256 };
  const sampleTarget = { modes: ['Aplicar'], triggersSha256: 'b'.repeat(64), fromMigrations: 14,
    structures: { 14: plan.baseline.structureSha256, 15: 'a'.repeat(64) } };
  const main = 'seaf_gestao_hml';
  const record = {
    ...context, status: 'aprovado', dba: { decision: 'aprovado', name: 'mock', reference: 'mock' },
    operation: { decision: 'aprovado', name: 'mock', reference: 'mock' },
    operator: 'mock', tlsEvidence: 'mock', recovery: 'mock', revocation: 'mock', ticket: 'mock',
    from: '2026-12-03T00:00:00Z', until: '2026-12-03T08:00:00Z',
    targets: {
      [db]: { ...sampleTarget, account: 'seaf_hml_ddl_test', grants: minimumGrants(db, pending) },
      [main]: { ...sampleTarget, account: 'seaf_hml_ddl_app', grants: minimumGrants(main, pending) },
    },
  };
  const now = Date.parse('2026-12-03T04:00:00Z');
  assert.doesNotThrow(() => reviewApproval(record, context, plan, db, 'Aplicar', undefined, now));
  assert.throws(() => reviewApproval(record, context, plan, db, 'Aplicar', undefined, now + 24 * 60 * 60 * 1000), /JANELA/);
  assert.throws(() => reviewApproval(record, context, plan, main, 'Aplicar', undefined, now), /ACEITE_TESTE/);
  const noTarget = JSON.parse(JSON.stringify(record));
  delete noTarget.targets[db].structures[15];
  assert.throws(() => reviewApproval(noTarget, context, plan, db, 'Aplicar', undefined, now), /ESTRUTURA_APROVADA/);
  const divergent = { ...record, manifestSha256: 'f'.repeat(64) };
  assert.throws(() => reviewApproval(divergent, context, plan, db, 'Aplicar', undefined, now), /APROVACAO_PENDENTE/);
  const wrongDestination = { ...record, targets: { ...record.targets, [db]: { ...record.targets[db], account: 'seaf_hml_ddl_app' } } };
  assert.throws(() => reviewApproval(wrongDestination, context, plan, db, 'Aplicar', undefined, now), /ESCOPO_APROVACAO/);
  assert.throws(() => reviewApproval(record, context, plan, 'seaf_hml_ref_block01', 'Aplicar', undefined, now), /DESTINO/);
  const later = { name: '20261207120000_new_additive_table', sha256: 'd'.repeat(64),
    statements: ['CREATE TABLE fixture (id INT PRIMARY KEY);'], referenceTables: [], createTables: ['fixture'] };
  const next = { ...plan, files: [...plan.files, later] };
  const historicalRow = {
    migration_name: pending[0].name, checksum: pending[0].sha256, finished_at: new Date(),
    rolled_back_at: null, applied_steps_count: pending[0].statements.length,
  };
  assert.equal(appliedPrefix([...baseRows, historicalRow], next), 15);
  assert.deepEqual(next.files.slice(15), [later]);

  const targets = {
    [db]: { ...record.targets[db], fromMigrations: 15, structures: { 15: 'a'.repeat(64), 16: 'c'.repeat(64) },
      grants: minimumGrants(db, [later]) },
    [main]: { ...record.targets[main], modes: ['Diagnosticar'], structures: {
      14: next.baseline.structureSha256, 15: 'b'.repeat(64), 16: 'e'.repeat(64),
    }, grants: minimumGrants(main, next.files.slice(14)) },
  };
  const release = { ...record, targets };
  const testApproval = reviewApproval(release, context, next, db, 'Aplicar', undefined, now);
  const mainApproval = reviewApproval(release, context, next, main, 'Diagnosticar', undefined, now);
  assert.equal(testApproval.fromMigrations, 15);
  assert.equal(mainApproval.fromMigrations, 14);
  assert.notEqual(testApproval.structures[16], mainApproval.structures[16]);
});
