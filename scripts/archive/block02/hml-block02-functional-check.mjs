import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import mariadb from 'mariadb';
import { buildDatabaseConnection } from '../backend/src/infrastructure/database/connection-policy.js';
import { assertHmlServer, HML_DATABASE, HML_TEST_DATABASE } from '../backend/src/config/hml.js';

const root = '.artifacts/hml-mariadb';
const ca = `${root}/tls-staging/ca.pem`;
const admin = JSON.parse(fs.readFileSync(`${root}/admin.json`, 'utf8'));
const discardable = 'seaf_hml_ref_block02';

async function connect(database) {
  const url = `mysql://${encodeURIComponent(admin.user)}:${encodeURIComponent(admin.password)}@127.0.0.1:3307/${database}`;
  const connection = await mariadb.createConnection({
    ...buildDatabaseConnection(url, { DB_TRANSPORT: 'tls', DB_TLS_CA_FILE: ca }),
    multipleStatements: false,
  });
  const [server] = await connection.query(`SELECT DATABASE() db, @@port port, @@server_id instanceId,
    @@bind_address bindAddress, @@datadir dataDirectory, VERSION() version`);
  assertHmlServer(server);
  assert.equal(server.db, database);
  return connection;
}

async function count(connection, table) {
  const [row] = await connection.query(`SELECT COUNT(*) count FROM \`${table}\``);
  return Number(row.count);
}

const report = { database: discardable, checks: [] };
let db;
let audit;
try {
  db = await connect(discardable);
  const [tables] = await db.query(`SELECT COUNT(*) count FROM information_schema.TABLES
    WHERE TABLE_SCHEMA=? AND TABLE_NAME IN (
      'task_deliberations','task_deliberation_events','task_deliberation_attachments',
      'process_categories','process_types','administrative_actions',
      'administrative_rule_versions','administrative_diligence_steps',
      'task_process_bindings','task_diligences','task_diligence_events',
      'task_diligence_attachments','task_administrative_leaves',
      'task_administrative_manifestations')`, [discardable]);
  assert.equal(Number(tables.count), 14);
  report.checks.push({ name: '14 tabelas candidatas presentes', passed: true });

  const [user] = await db.query(`SELECT id FROM users WHERE deletedAt IS NULL LIMIT 1`);
  const [assignment] = await db.query(`SELECT a.id, a.userId, a.cycleId, c.taskId,
    c.version, c.status, t.teamId, t.currentCycleId
    FROM task_assignments a
    JOIN task_cycles c ON c.id=a.cycleId
    JOIN tasks t ON t.id=c.taskId
    WHERE a.endedAt IS NULL AND t.deletedAt IS NULL
    LIMIT 1`);
  assert(user?.id && assignment?.id);
  const task = { id: assignment.taskId, teamId: assignment.teamId };
  const cycle = { id: assignment.cycleId, version: assignment.version, status: assignment.status };
  const [calendar] = await db.query(`SELECT id FROM calendar_versions LIMIT 1`);
  assert(calendar?.id);

  await db.beginTransaction();
  const suffix = randomUUID();
  const categoryId = randomUUID();
  await db.query(`INSERT INTO process_categories (id,name) VALUES (?,?)`,
    [categoryId, `B02 Categoria Sintética ${suffix}`]);
  const typeId = randomUUID();
  await db.query(`INSERT INTO process_types (id,categoryId,name) VALUES (?,?,?)`,
    [typeId, categoryId, `B02 Tipo Sintético ${suffix}`]);
  const actionId = randomUUID();
  await db.query(`INSERT INTO administrative_actions (id,processTypeId,name) VALUES (?,?,?)`,
    [actionId, typeId, `B02 Ação Sintética ${suffix}`]);
  const ruleId = randomUUID();
  await db.query(`INSERT INTO administrative_rule_versions
    (id,actionId,authorId,revision,status,analysisDays,unit,startEvent,reference,justification,
     suspendOnDispatch,timeoutPolicy,extensionLimit,noticeBeforeDays,fictional)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  [ruleId, actionId, user.id, 1, 'PENDING', 15, 'BUSINESS_DAYS', 'FORWARDED_TO_ANALYST',
    `B02-${suffix}`, 'Fixture sintética exclusivamente para homologação',
    false, 'RESUME_AT_DEADLINE', 1, 1, true]);
  await db.query(`INSERT INTO administrative_diligence_steps (id,ruleVersionId,position,days,unit)
    VALUES (?,?,?,?,?)`, [randomUUID(), ruleId, 1, 7, 'BUSINESS_DAYS']);
  await db.commit();
  report.checks.push({ name: 'catálogo relacional sintético criado', passed: true });

  await db.beginTransaction();
  await db.query(`INSERT INTO task_process_bindings
    (taskId,ruleVersionId,calendarVersionId,incidenceAt,analysisStartAt,originalDeadlineAt)
    VALUES (?,?,?,?,?,?)`,
  [task.id, ruleId, calendar.id, new Date(), new Date(), new Date(Date.now() + 15 * 86400000)]);
  await db.commit();
  report.checks.push({ name: 'vínculo processual sintético criado', passed: true });

  await db.beginTransaction();
  const deliberationId = randomUUID();
  await db.query(`INSERT INTO task_deliberations (id,cycleId,requestedById,authorityId,status)
    VALUES (?,?,?,?,?)`, [deliberationId, cycle.id, user.id, user.id, 'PENDING']);
  const deliberationEventId = randomUUID();
  await db.query(`INSERT INTO task_deliberation_events
    (id,deliberationId,actorId,kind,description,reason,sequence)
    VALUES (?,?,?,?,?,?,?)`,
  [deliberationEventId, deliberationId, user.id, 'REQUESTED',
    'B02 deliberação sintética', 'Fixture sem efeito administrativo real', 1]);
  await db.commit();
  report.checks.push({ name: 'deliberação append-only sintética criada', passed: true });

  await db.beginTransaction();
  const diligenceId = randomUUID();
  await db.query(`INSERT INTO task_diligences
    (id,taskId,cycleId,ruleVersionId,createdById,recipientName,recipientType,status,ordinal,days,unit,sentAt,suspendFrom)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  [diligenceId, task.id, cycle.id, ruleId, user.id, 'Destinatário Sintético B02',
    'EXTERNAL', 'SENT', 1, 7, 'BUSINESS_DAYS', new Date(), new Date()]);
  await db.query(`INSERT INTO task_diligence_events
    (id,diligenceId,actorId,kind,details,officialReference,occurredAt)
    VALUES (?,?,?,?,?,?,?)`,
  [randomUUID(), diligenceId, user.id, 'SEND',
    'B02 diligência sintética enviada', `SIGADOC-B02-${suffix}`, new Date()]);
  await db.commit();
  report.checks.push({ name: 'diligência sintética enviada com suspensão', passed: true });

  await db.beginTransaction();
  const leaveId = randomUUID();
  await db.query(`INSERT INTO task_administrative_leaves
    (id,taskId,cycleId,assignmentId,authorityId,type,reference,reason,startAt,plannedReturnAt)
    VALUES (?,?,?,?,?,?,?,?,?,?)`,
  [leaveId, task.id, cycle.id, assignment.id, user.id, 'VACATION',
    `B02-AFAST-${suffix}`, 'Fixture sintética', new Date(), new Date(Date.now() + 86400000)]);
  await db.query(`UPDATE task_administrative_leaves SET returnedAt=?, returnReason=?, returnAuthorityId=? WHERE id=?`,
    [new Date(), 'Retorno sintético fixture', user.id, leaveId]);
  await db.commit();
  report.checks.push({ name: 'afastamento e retorno efetivo sintéticos criados', passed: true });

  await db.beginTransaction();
  await db.query(`INSERT INTO task_administrative_manifestations
    (id,taskId,cycleId,registeredById,reference,description,occurredAt)
    VALUES (?,?,?,?,?,?,?)`,
  [randomUUID(), task.id, cycle.id, user.id, `B02-MANIFEST-${suffix}`,
    'Manifestação sintética sem efeito normativo', new Date()]);
  await db.commit();
  report.checks.push({ name: 'manifestação sintética registrada', passed: true });

  await db.beginTransaction();
  await db.query(`INSERT INTO process_categories (id,name) VALUES (?,?)`,
    [randomUUID(), `B02 Rollback ${suffix}`]);
  await db.rollback();
  const [rollbackCount] = await db.query(`SELECT COUNT(*) count FROM process_categories
    WHERE name=?`, [`B02 Rollback ${suffix}`]);
  assert.equal(Number(rollbackCount.count), 0);
  report.checks.push({ name: 'rollback atômico confirmado', passed: true });

  const lockKey = `b02-lock-${suffix}`;
  await db.query(`SELECT GET_LOCK(?,0)`, [lockKey]);
  await db.query(`SELECT SLEEP(0.05)`);
  const [owner] = await db.query(`SELECT IS_USED_LOCK(?) owner`, [lockKey]);
  assert(Number(owner.owner));
  await db.query(`SELECT RELEASE_LOCK(?)`, [lockKey]);
  report.checks.push({ name: 'lock exclusivo do MariaDB confirmado', passed: true });

  const [orphans] = await db.query(`SELECT
    (SELECT COUNT(*) FROM task_deliberations d LEFT JOIN task_cycles c ON c.id=d.cycleId WHERE c.id IS NULL) deliberations,
    (SELECT COUNT(*) FROM task_diligences d LEFT JOIN tasks t ON t.id=d.taskId WHERE t.id IS NULL) diligences,
    (SELECT COUNT(*) FROM task_administrative_leaves l LEFT JOIN tasks t ON t.id=l.taskId WHERE t.id IS NULL) leaves,
    (SELECT COUNT(*) FROM task_administrative_manifestations m LEFT JOIN tasks t ON t.id=m.taskId WHERE t.id IS NULL) manifestations`);
  assert(Object.values(orphans).every((value) => Number(value) === 0));
  report.checks.push({ name: 'ausência de órfãos nas novas entidades', passed: true });

  const testAudit = await connect(HML_TEST_DATABASE);
  audit = testAudit;
  const [testHistory] = await audit.query(`SELECT COUNT(*) count FROM _prisma_migrations`);
  assert.equal(Number(testHistory.count), 15);
  await testAudit.end();
  const mainAudit = await connect(HML_DATABASE);
  audit = mainAudit;
  const [mainHistory] = await audit.query(`SELECT COUNT(*) count FROM _prisma_migrations`);
  assert.equal(Number(mainHistory.count), 15);
  report.checks.push({ name: 'bancos permanentes permanecem com 15 migrações', passed: true });

  fs.writeFileSync('.artifacts/hml-mariadb/tls-staging/bloco02-funcional-conectado.json',
    JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify(report, null, 2));
} finally {
  await Promise.allSettled([db, audit].filter(Boolean).map((connection) => connection.end()));
}
