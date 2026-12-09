import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { URL } from 'node:url';
import { hash, statementsFor } from '../../../scripts/hml-migration-policy.mjs';
import { loadIncrementalPlan } from '../../../scripts/hml-incremental-plan.mjs';
import { loadBlock02Plan } from '../../../scripts/hml-block02-plan.mjs';

const manifest = JSON.parse(readFileSync(new URL('../../../scripts/hml-migration-manifest-BLOCO02-candidate.json', import.meta.url)));

test('a correção isolada do clone restaura a mesma proteção de auditoria da baseline', () => {
  const source = (relative) => readFileSync(new URL('../../prisma/' + relative, import.meta.url), 'utf8');
  const [candidate] = statementsFor(source('hml-candidates/20261207120000_restore_audit_update_guard/migration.sql'));
  const original = statementsFor(source('migrations/20261111171000_add_integrity_constraints/migration.sql'))
    .find((sql) => sql.includes('CREATE TRIGGER `trg_audit_events_append_only_update`'));

  assert.equal(candidate, original);
  assert.match(candidate, /BEFORE UPDATE ON `audit_events`\nFOR EACH ROW/);
  assert.match(candidate, /SIGNAL SQLSTATE '45000'/);
  assert.equal(manifest.pending.some(({ name }) => name === '20261207120000_restore_audit_update_guard'), false);
});

test('lote candidato mantém a versão operacional e valida SQL aditivo e ordem das FKs', () => {
  const original = loadIncrementalPlan();
  assert.equal(original.files.length, manifest.baseline.migrations);
  assert.equal(original.manifestSha256, manifest.baseline.manifestSha256);
  assert.equal(manifest.status, 'CANDIDATE_UNQUALIFIED');
  assert.equal(manifest.pending.length, 6);

  const known = new Set(['users', 'tasks', 'task_cycles', 'task_assignments', 'task_attachments', 'calendar_versions']);
  for (const entry of manifest.pending) {
    const sql = readFileSync(new URL('../../../backend/prisma/hml-candidates/' + entry.name + '/migration.sql', import.meta.url));
    assert.equal(hash(sql), entry.sha256);
    const plan = statementsFor(sql.toString('utf8'));
    assert.equal(plan.length, entry.instructions);
    const creates = [];
    const refs = new Set();
    for (const statement of plan) {
      const table = /^CREATE TABLE \x60([a-z0-9_]+)\x60\s*\(/i.exec(statement)?.[1];
      assert(table && !known.has(table));
      for (const [, dependent] of statement.matchAll(/\bREFERENCES\s+\x60([a-z0-9_]+)\x60\s*\(/gi)) {
        assert(known.has(dependent), dependent + ' precisa existir antes da FK');
        refs.add(dependent);
      }
      known.add(table);
      creates.push(table);
    }
    assert.deepEqual(creates, entry.createTables);
    assert.deepEqual([...refs].sort(), entry.referenceTables);
  }
});

test('manifesto executor do Bloco 02 conserva a baseline 15 e carrega seis migrações aditivas', () => {
  const plan = loadBlock02Plan();
  assert.equal(plan.baseline.migrations, 15);
  assert.equal(plan.files.length, 6);
  assert.equal(new Set(plan.files.flatMap((file) => file.createTables)).size, 14);
  assert.equal(plan.files.reduce((sum, file) => sum + file.statements.length, 0), 14);
});
