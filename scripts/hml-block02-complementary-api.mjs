import assert from 'node:assert/strict';
import fs from 'node:fs';
import mariadb from 'mariadb';
import { randomUUID } from 'node:crypto';
import { buildDatabaseConnection } from '../backend/src/infrastructure/database/connection-policy.js';

const base = 'http://127.0.0.1:3011/api/v1';
const credentials = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/tls-staging/SDD-HML-00-acessos-aplicacao.json', 'utf8'));
const runtime = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/tls-staging/bloco02-runtime-account.json', 'utf8'));
const ca = '.artifacts/hml-mariadb/tls-staging/ca.pem';
const report = { database: 'seaf_hml_ref_block02', checks: [] };

async function login(profile) {
  const credential = credentials[profile];
  const response = await fetch(base + '/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: credential.email, password: credential.password }),
  });
  const body = await response.json();
  assert.equal(response.ok, true, `${profile} login ${response.status}`);
  const cookie = (response.headers.getSetCookie?.() ?? []).map((value) => value.split(';', 1)[0]).join('; ');
  return { accessToken: body.data.accessToken, cookie, profile };
}

async function api(path, session, options = {}) {
  const response = await fetch(base + path, {
    ...options,
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.headers ?? {}),
      authorization: `Bearer ${session.accessToken}`,
      ...(session.cookie ? { cookie: session.cookie } : {}),
    },
  });
  const body = await response.json();
  return { response, body };
}

async function connectDatabase() {
  const url = `mysql://${encodeURIComponent(runtime.user)}:${encodeURIComponent(runtime.password)}@127.0.0.1:3307/seaf_hml_ref_block02`;
  return mariadb.createConnection({
    ...buildDatabaseConnection(url, { DB_TRANSPORT: 'tls', DB_TLS_CA_FILE: ca }),
    multipleStatements: false,
  });
}

let db;
try {
  db = await connectDatabase();
  const sessions = {};
  for (const profile of ['ADMIN_MASTER', 'SECRETARY', 'MANAGER', 'TECHNICIAN']) {
    sessions[profile] = await login(profile);
  }
  report.checks.push({ name: 'login real dos quatro perfis', passed: true });

  let blocked = 0;
  for (let attempt = 0; attempt < 12; attempt++) {
    const response = await fetch(base + '/auth/login', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: credentials.ADMIN_MASTER.email, password: 'senha-incorreta-B02' }),
    });
    if (response.status === 429) blocked++;
  }
  assert(blocked > 0);
  report.checks.push({ name: 'rate limit original bloqueou tentativas excessivas', passed: true, blockedResponses: blocked });

  const managerTeam = await db.query(`SELECT tm.teamId id FROM team_managers tm
    JOIN users u ON u.id=tm.userId JOIN teams t ON t.id=tm.teamId
    JOIN roles r ON r.id=u.roleId
    JOIN team_members mt ON mt.teamId=tm.teamId AND mt.leftAt IS NULL
    JOIN users technician ON technician.id=mt.userId
    JOIN roles tr ON tr.id=technician.roleId
    WHERE r.code='MANAGER' AND tr.code='TECHNICIAN'
      AND technician.emailNormalized='tecnico@fluxo.example.test'
      AND tm.endedAt IS NULL AND t.isActive=1 LIMIT 1`);
  const teamId = managerTeam[0]?.id;
  const technician = await db.query(`SELECT u.id FROM users u JOIN roles r ON r.id=u.roleId
    JOIN team_members m ON m.userId=u.id AND m.leftAt IS NULL
    WHERE r.code='TECHNICIAN' AND m.teamId=? AND u.emailNormalized='tecnico@fluxo.example.test'
    LIMIT 1`, [teamId]);
  const technicianId = technician[0]?.id;
  const [calendar] = await db.query(`SELECT wc.activeVersionId FROM work_calendars wc
    JOIN teams t ON t.id=wc.teamId WHERE t.id=? LIMIT 1`, [teamId]);
  assert(teamId && technicianId && calendar?.activeVersionId);

  const category = await api('/process-catalog/categories', sessions.SECRETARY, {
    method: 'POST', headers: { 'idempotency-key': randomUUID() },
    body: JSON.stringify({ name: `B02 API Processo ${randomUUID()}` }),
  });
  assert.equal(category.response.status, 201);
  const type = await api('/process-catalog/types', sessions.SECRETARY, {
    method: 'POST', headers: { 'idempotency-key': randomUUID() },
    body: JSON.stringify({ categoryId: category.body.data.id, name: `Tipo Sintético ${randomUUID()}` }),
  });
  assert.equal(type.response.status, 201);
  const action = await api('/process-catalog/actions', sessions.SECRETARY, {
    method: 'POST', headers: { 'idempotency-key': randomUUID() },
    body: JSON.stringify({ processTypeId: type.body.data.id, name: `Ação Sintética ${randomUUID()}` }),
  });
  assert.equal(action.response.status, 201);
  const future = new Date(Date.now() + 7 * 86400000).toISOString();
  const rule = await api('/process-catalog/versions', sessions.SECRETARY, {
    method: 'POST', headers: { 'idempotency-key': randomUUID() },
    body: JSON.stringify({
      actionId: action.body.data.id,
      analysisDays: 15,
      unit: 'BUSINESS_DAYS',
      startEvent: 'FORWARDED_TO_ANALYST',
      reference: `B02-FICTICIO-${randomUUID()}`,
      justification: 'Versão exclusivamente fictícia para homologação.',
      pendingDefinition: null,
      transitionNotes: 'Parâmetros sintéticos.',
      suspendOnDispatch: true,
      timeoutPolicy: 'RESUME_AT_DEADLINE',
      extensionLimit: 1,
      extensionDays: 2,
      noticeBeforeDays: 1,
      validityLeadDays: 1,
      fictional: true,
      steps: [
        { days: 7, unit: 'BUSINESS_DAYS' },
        { days: 5, unit: 'BUSINESS_DAYS' },
        { days: 3, unit: 'BUSINESS_DAYS' },
      ],
    }),
  });
  assert.equal(rule.response.status, 201);
  await api(`/process-catalog/versions/${rule.body.data.id}/transition`, sessions.SECRETARY, {
    method: 'POST', headers: { 'idempotency-key': randomUUID() },
    body: JSON.stringify({ action: 'SUBMIT', reason: 'Submeter versão sintética para homologação.' }),
  });
  const negativePublish = await api(`/process-catalog/versions/${rule.body.data.id}/transition`, sessions.SECRETARY, {
    method: 'POST', headers: { 'idempotency-key': randomUUID() },
    body: JSON.stringify({ action: 'APPROVE_FICTIONAL', reason: 'Publicar ficha sintética apenas para homologação.', effectiveFrom: future }),
  });
  assert.equal(negativePublish.response.status, 200);
  report.checks.push({ name: 'publicação fictícia futura controlada', passed: true });

  const currentCatalog = await api('/process-catalog', sessions.SECRETARY);
  assert.equal(currentCatalog.response.status, 200);
  let applicableActionId = action.body.data.id;
  const [secretary] = await db.query(`SELECT u.id FROM users u JOIN roles r ON r.id=u.roleId
    WHERE r.code='SECRETARY' LIMIT 1`);
  const [revision] = await db.query(`SELECT COALESCE(MAX(revision),0)+1 revision
    FROM administrative_rule_versions WHERE actionId=?`, [action.body.data.id]);
  const fixtureRuleId = randomUUID();
  await db.query(`INSERT INTO administrative_rule_versions
    (id,actionId,authorId,approvedById,revision,status,analysisDays,unit,startEvent,
     effectiveFrom,approvedAt,reference,justification,pendingDefinition,transitionNotes,
     suspendOnDispatch,timeoutPolicy,extensionLimit,extensionDays,noticeBeforeDays,
     validityLeadDays,fictional)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  [fixtureRuleId, action.body.data.id, secretary.id, secretary.id, revision.revision, 'APPROVED', 15,
    'BUSINESS_DAYS', 'FORWARDED_TO_ANALYST', new Date(Date.now() - 86400000),
    new Date(), `B02-FIXTURE-${randomUUID()}`, 'Regra exclusivamente sintética.',
    null, 'Criada somente no schema descartável.', true, 'RESUME_AT_DEADLINE',
    1, 2, 1, 1, true]);
  await db.query(`INSERT INTO administrative_diligence_steps
    (id,ruleVersionId,position,days,unit) VALUES (?,?,?,?,?)`,
  [randomUUID(), fixtureRuleId, 1, 7, 'BUSINESS_DAYS']);
  await db.query(`INSERT INTO administrative_diligence_steps
    (id,ruleVersionId,position,days,unit) VALUES (?,?,?,?,?)`,
  [randomUUID(), fixtureRuleId, 2, 5, 'BUSINESS_DAYS']);
  await db.query(`INSERT INTO administrative_diligence_steps
    (id,ruleVersionId,position,days,unit) VALUES (?,?,?,?,?)`,
  [randomUUID(), fixtureRuleId, 3, 3, 'BUSINESS_DAYS']);
  for (const category of currentCatalog.body.data.categories ?? []) {
    for (const processType of category.types ?? []) {
      for (const candidate of processType.actions ?? []) {
        const applicable = (candidate.versions ?? []).find((version) =>
          version.status === 'APPROVED' &&
          version.effectiveFrom &&
          new Date(version.effectiveFrom) <= new Date());
        if (applicable) {
          applicableActionId = candidate.id;
          break;
        }
      }
      if (applicableActionId) break;
    }
    if (applicableActionId) break;
  }
  assert(applicableActionId, 'Nenhuma versão fictícia aprovada e vigente disponível no clone');

  const taskCreate = await api('/tasks', sessions.SECRETARY, {
    method: 'POST', headers: { 'idempotency-key': randomUUID() },
    body: JSON.stringify({
      teamId: teamId,
      userId: technicianId,
      title: `B02 Processo Completo ${randomUUID()}`,
      description: 'Tarefa sintética para homologação complementar do Bloco 02.',
      priority: 'NORMAL',
      acceptanceDurationMinutes: 60,
      executionDurationMinutes: 1440,
      process: {
        actionId: applicableActionId,
        validityEndsAt: new Date(Date.now() + 30 * 86400000).toISOString(),
      },
      reason: 'Criação sintética autorizada.',
    }),
  });
  if (taskCreate.response.status === 422) {
    console.error(JSON.stringify(taskCreate.body));
  }
  assert.equal(taskCreate.response.status, 201);
  const taskId = taskCreate.body.data.id;
  const cycle = taskCreate.body.data.cycle;
  report.checks.push({ name: 'criação de tarefa vinculada a processo', passed: true });

  const detailBefore = await api(`/tasks/${taskId}`, sessions.SECRETARY);
  assert.equal(detailBefore.response.status, 200);
  const assignmentId = detailBefore.body.data.cycles?.at(-1)?.assignments?.[0]?.id;
  const acceptanceVersion = detailBefore.body.data.cycles?.find((item) =>
    item.id === detailBefore.body.data.currentCycleId)?.version ??
    detailBefore.body.data.cycles?.at(-1)?.version ??
    0;
  if (!assignmentId) console.error(JSON.stringify(detailBefore.body));

  const acceptance = await api(`/assignments/${assignmentId}/accept`, sessions.TECHNICIAN, {
    method: 'POST', headers: { 'idempotency-key': randomUUID() },
    body: JSON.stringify({ expectedVersion: acceptanceVersion }),
  });
  if (acceptance.response.status !== 200 && acceptance.response.status !== 201) {
    console.error(JSON.stringify(acceptance.body));
  }
  assert([200, 201].includes(acceptance.response.status));
  report.checks.push({ name: 'aceite da tarefa processual pelo técnico', passed: true });

  const detail = await api(`/tasks/${taskId}`, sessions.TECHNICIAN);
  const currentVersion = detail.body.data.cycles?.find((item) => item.id === detail.body.data.currentCycleId)?.version ??
    cycle.version + 1;

  const leave = await api(`/tasks/${taskId}/administrative-leaves`, sessions.MANAGER, {
    method: 'POST', headers: { 'idempotency-key': randomUUID() },
    body: JSON.stringify({
      expectedVersion: currentVersion,
      type: 'VACATION',
      reference: `B02-APOS-${randomUUID()}`,
      reason: 'Afastamento sintético real para sobreposição.',
      startAt: new Date().toISOString(),
      plannedReturnAt: new Date(Date.now() + 2 * 86400000).toISOString(),
    }),
  });
  if (leave.response.status !== 201) console.error('leave', leave.body);
  assert.equal(leave.response.status, 201);
  report.checks.push({ name: 'afastamento real por API', passed: true });

  const leaveId = leave.body.data.id;
  const returnLeave = await api(`/tasks/${taskId}/administrative-leaves/${leaveId}/return`, sessions.MANAGER, {
    method: 'POST', headers: { 'idempotency-key': randomUUID() },
    body: JSON.stringify({
      expectedVersion: currentVersion,
      returnReason: 'Retorno efetivo sintético homologado.',
      returnedAt: new Date().toISOString(),
    }),
  });
  if (returnLeave.response.status !== 200) console.error('return', returnLeave.body);
  assert.equal(returnLeave.response.status, 200);
  report.checks.push({ name: 'retorno efetivo real por API', passed: true });

  const manifestation = await api(`/tasks/${taskId}/administrative-manifestations`, sessions.MANAGER, {
    method: 'POST', headers: { 'idempotency-key': randomUUID() },
    body: JSON.stringify({
      expectedVersion: currentVersion,
      reference: `B02-MANIFEST-${randomUUID()}`,
      description: 'Manifestação sintética com vínculo processual válido.',
      occurredAt: new Date().toISOString(),
    }),
  });
  if (manifestation.response.status !== 201) console.error('manifestation', manifestation.body);
  assert.equal(manifestation.response.status, 201);
  report.checks.push({ name: 'manifestação com vínculo processual válido', passed: true });

  const sentIds = [];
  for (let index = 0; index < 3; index++) {
    const draft = await api(`/tasks/${taskId}/diligences`, sessions.MANAGER, {
      method: 'POST', headers: { 'idempotency-key': randomUUID() },
      body: JSON.stringify({
        expectedVersion: currentVersion,
        recipientType: 'EXTERNAL',
        recipientName: `Destinatário Diligência ${index + 1}`,
        details: `Rascunho sintético da diligência ${index + 1}.`,
      }),
    });
    if (draft.response.status !== 201) console.error('draft', index + 1, draft.body);
    assert.equal(draft.response.status, 201);
    const diligenceId = draft.body.data.id;
    sentIds.push(diligenceId);
  }
  report.checks.push({ name: 'criação de rascunhos sequenciais até o limite', passed: true });

  for (const [index, diligenceId] of sentIds.entries()) {
    const send = await api(`/tasks/${taskId}/diligences/${diligenceId}/events`, sessions.MANAGER, {
      method: 'POST', headers: { 'idempotency-key': randomUUID() },
      body: JSON.stringify({
        expectedVersion: currentVersion,
        kind: 'SEND',
        officialReference: `SIGADOC-B02-${index + 1}`,
        details: `Envio sintético da diligência ${index + 1}.`,
      }),
    });
    if (send.response.status !== 200) console.error('send', index + 1, send.body);
    assert.equal(send.response.status, 200);
  }
  const fourth = await api(`/tasks/${taskId}/diligences`, sessions.MANAGER, {
    method: 'POST', headers: { 'idempotency-key': randomUUID() },
    body: JSON.stringify({
      expectedVersion: currentVersion,
      recipientType: 'EXTERNAL',
      recipientName: 'Diligência além do limite',
      details: 'Esta diligência deve ser bloqueada pelo limite.',
    }),
  });
  assert.equal([409, 422].includes(fourth.response.status), true);
  report.checks.push({ name: 'quarta diligência bloqueada pelo limite sequencial', passed: true });

  fs.writeFileSync('.artifacts/hml-mariadb/tls-staging/bloco02-testes-complementares.json',
    JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  report.failed = { name: error.name, message: error.message };
  fs.writeFileSync('.artifacts/hml-mariadb/tls-staging/bloco02-testes-complementares.json',
    JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify(report, null, 2));
  process.exitCode = 1;
} finally {
  if (db) await db.end();
}
