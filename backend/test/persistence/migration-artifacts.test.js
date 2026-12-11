import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';

const readProjectFile = (relativePath) =>
  readFile(new URL(`../../${relativePath}`, import.meta.url), 'utf8');

describe('artefatos de migração', () => {
  it('contém as entidades mínimas previstas no SDD 03', async () => {
    const schema = await readProjectFile('prisma/schema.prisma');
    const requiredModels = [
      'Role',
      'User',
      'Team',
      'TeamMember',
      'TeamManager',
      'Task',
      'TaskCycle',
      'TaskAssignment',
      'TaskRequest',
      'TaskPauseInterval',
      'DeadlineChange',
      'TaskImage',
      'WorkCalendar',
      'CalendarVersion',
      'WorkSchedule',
      'CalendarException',
      'AuditEvent',
      'Notification',
      'OutboxEvent',
      'EmailDelivery',
      'IdempotencyKey',
      'UserSession',
    ];

    for (const model of requiredModels) {
      assert.match(schema, new RegExp(`model ${model} \\{`));
    }
  });

  it('versiona as unicidades ativas e FKs compostas no SQL MariaDB', async () => {
    const migration = await readProjectFile(
      'prisma/migrations/20261111171000_add_integrity_constraints/migration.sql',
    );

    for (const token of [
      'activeTaskKey',
      'activeCycleKey',
      'activeAssignmentKey',
      'pendingRequestKey',
      'tasks_current_cycle_same_task_fkey',
      'task_requests_assignment_cycle_fkey',
      'trg_tasks_no_nested_subtask_insert',
      'trg_audit_events_append_only_update',
    ]) {
      assert.match(migration, new RegExp(token));
    }

    assert.doesNotMatch(migration, /DROP\s+(DATABASE|SCHEMA)/i);
  });

  it('protege o histórico publicado e as exceções de calendário no SQL MariaDB', async () => {
    const migration = await readProjectFile(
      'prisma/migrations/20261112110000_calendar_history_guards/migration.sql',
    );

    for (const token of [
      'holidayDateKey',
      'publishedAt',
      'trg_calendar_versions_no_overlap_update',
      'trg_work_schedules_no_overlap_insert',
      'trg_calendar_exceptions_validate_update',
      'trg_calendar_exceptions_validate_insert',
    ]) assert.match(migration, new RegExp(token));

    assert.doesNotMatch(migration, /DROP\s+(DATABASE|SCHEMA)/i);
  });

  it('mantém o manifesto s07-installation.json com as 24 migrações e checksums íntegros', async () => {
    const raw = await readProjectFile('prisma/s07-installation.json');
    const manifest = JSON.parse(raw);
    assert.equal(manifest.migrations.length, 24);

    let previousName = '';
    for (const entry of manifest.migrations) {
      assert.ok(entry.name > previousName, `Ordem cronológica inválida: ${entry.name}`);
      previousName = entry.name;
      const sql = await readProjectFile(`prisma/${entry.path}`);
      const digest = createHash('sha256').update(sql, 'utf8').digest('hex');
      assert.equal(digest, entry.sha256, `Checksum divergente para ${entry.name}`);
    }

    assert.equal(manifest.migrations[21].name, '20261207150000_universal_diligence_rule_sets');
    assert.equal(manifest.migrations[22].name, '20261211120000_database_attachment_storage');
    assert.equal(manifest.migrations[23].name, '20261211150000_rename_storage_tables_pt');
  });
});
