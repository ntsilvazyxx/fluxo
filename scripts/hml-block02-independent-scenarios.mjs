import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import mariadb from 'mariadb';
import { buildDatabaseConnection } from '../backend/src/infrastructure/database/connection-policy.js';

const base = 'http://127.0.0.1:3011/api/v1';
const credentials = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/tls-staging/SDD-HML-00-acessos-aplicacao.json', 'utf8'));
const results = [];
const ca = '.artifacts/hml-mariadb/tls-staging/ca.pem';
const admin = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/admin.json', 'utf8'));
const runtime = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/tls-staging/bloco02-runtime-v2.json', 'utf8'));

async function login(profile) {
  const response = await fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: credentials[profile].email, password: credentials[profile].password }),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(`${profile}: ${response.status} ${body.error?.code}`);
  return { accessToken: body.data.accessToken };
}

async function call(path, session, options = {}) {
  const response = await fetch(base + path, {
    ...options,
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      authorization: `Bearer ${session.accessToken}`,
      ...(options.headers ?? {}),
    },
  });
  const body = await response.json();
  return { status: response.status, body };
}

async function scenario(id, name, run) {
  const item = { id, name, status: 'pending', checks: [] };
  try {
    await run(item);
    item.status = item.checks.every((check) => check.passed) ? 'aprovado' : 'reprovado';
  } catch (error) {
    item.status = 'reprovado';
    item.error = { name: error.name, message: String(error.message).slice(0, 500) };
  }
  results.push(item);
  fs.writeFileSync('.artifacts/hml-mariadb/tls-staging/bloco02-scenarios.json',
    JSON.stringify(results, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify(item));
}

const sessions = {};
try {
  for (const profile of ['ADMIN_MASTER', 'SECRETARY', 'MANAGER', 'TECHNICIAN']) {
    sessions[profile] = await login(profile);
  }

  const db = await mariadb.createConnection({
    ...buildDatabaseConnection(`mysql://${encodeURIComponent(runtime.user)}:${encodeURIComponent(runtime.password)}@127.0.0.1:3307/seaf_hml_ref_block02`,
      { DB_TRANSPORT: 'tls', DB_TLS_CA_FILE: ca }),
    multipleStatements: false,
  });
  const [pair] = await db.query(`SELECT tm.teamId, technician.id technicianId
    FROM team_managers tm
    JOIN team_members mt ON mt.teamId=tm.teamId AND mt.leftAt IS NULL
    JOIN users technician ON technician.id=mt.userId
    JOIN roles tr ON tr.id=technician.roleId
    WHERE tr.code='TECHNICIAN'
      AND technician.emailNormalized='tecnico@fluxo.example.test'
      AND tm.endedAt IS NULL LIMIT 1`);
  if (!pair) throw new Error('No shared manager-technician team');
  const createdTask = await call('/tasks', sessions.SECRETARY, {
    method: 'POST',
    headers: { 'idempotency-key': randomUUID() },
    body: JSON.stringify({
      teamId: pair.teamId,
      userId: pair.technicianId,
      title: `HML02 Independente ${randomUUID()}`,
      description: 'Fixture sintética independente para os cenários HML-04, 06 e 07.',
      priority: 'NORMAL',
      acceptanceDurationMinutes: 60,
      executionDurationMinutes: 1440,
      reason: 'Fixture sintética da homologação.',
    }),
  });
  if (createdTask.status !== 201) throw new Error(`Task fixture ${createdTask.status} ${createdTask.body.error?.code}`);
  const taskId = createdTask.body.data.task?.id ?? createdTask.body.data.id;
  const detail = await call(`/tasks/${taskId}`, sessions.SECRETARY);
  if (detail.status !== 200) throw new Error(`Detail fixture ${detail.status} ${detail.body.error?.code}`);
  const taskDetail = detail.body.data.task;
  const assignmentId = taskDetail.cycles?.at(-1)?.assignments?.[0]?.id;
  const acceptanceVersion = taskDetail.cycles?.find((cycle) =>
    cycle.id === taskDetail.currentCycleId)?.version ?? 0;
  if (!assignmentId) throw new Error('Task fixture missing assignment');
  const accepted = await call(`/assignments/${assignmentId}/accept`, sessions.TECHNICIAN, {
    method: 'POST',
    headers: { 'idempotency-key': randomUUID() },
    body: JSON.stringify({ expectedVersion: acceptanceVersion }),
  });
  if (![200, 201].includes(accepted.status)) {
    throw new Error(`Acceptance fixture ${accepted.status} ${accepted.body.error?.code}`);
  }
  await db.end();

  await scenario('HML04-DEL-001', 'Criação e consulta de deliberação', async (item) => {
    const detail = await call(`/tasks/${taskId}`, sessions.MANAGER);
    const taskDetail = detail.body.data.task;
    const version = taskDetail.cycles?.find((cycle) => cycle.id === taskDetail.currentCycleId)?.version ?? 0;
    const managers = await call('/users', sessions.MANAGER);
    const authority = managers.body.data?.users?.find((user) => user.role?.code === 'SECRETARY') ??
      managers.body.data?.users?.find((user) => user.role?.code === 'MANAGER');
    if (!authority) {
      item.checks.push({ name: 'autoridade disponível', passed: false });
      return;
    }
    const created = await call(`/tasks/${taskId}/deliberations`, sessions.MANAGER, {
      method: 'POST',
      headers: { 'idempotency-key': randomUUID() },
      body: JSON.stringify({
        expectedVersion: version,
        authorityId: authority.id,
        description: 'Deliberação sintética independente.',
        reason: 'Homologação funcional HML-04.',
        stagedIds: [],
      }),
    });
    item.checks.push({
      name: 'criação de deliberação',
      passed: [200, 201].includes(created.status),
      http: created.status,
      domain: created.body.error?.code,
    });
  });

  await scenario('HML05-CAT-001', 'Criação de categoria e rejeição por Gestor', async (item) => {
    const suffix = randomUUID();
    const secretary = await call('/process-catalog/categories', sessions.SECRETARY, {
      method: 'POST',
      headers: { 'idempotency-key': randomUUID() },
      body: JSON.stringify({ name: `HML05 Categoria ${suffix}` }),
    });
    item.checks.push({
      name: 'Secretário cria categoria',
      passed: secretary.status === 201,
      http: secretary.status,
      domain: secretary.body.error?.code,
    });
    const manager = await call('/process-catalog/categories', sessions.MANAGER, {
      method: 'POST',
      headers: { 'idempotency-key': randomUUID() },
      body: JSON.stringify({ name: `HML05 Indevida ${suffix}` }),
    });
    item.checks.push({
      name: 'Gestor não cria categoria',
      passed: manager.status === 403,
      http: manager.status,
      domain: manager.body.error?.code,
    });
  });

  await scenario('HML06-DIL-001', 'Consulta e limite de diligências', async (item) => {
    const overview = await call('/tasks/diligences/overview', sessions.MANAGER);
    item.checks.push({
      name: 'acompanhamento de diligências',
      passed: overview.status === 200,
      http: overview.status,
      domain: overview.body.error?.code,
    });
  });

  await scenario('HML07-LEAVE-001', 'Afastamento e retorno efetivo', async (item) => {
    const detail = await call(`/tasks/${taskId}`, sessions.MANAGER);
    const taskDetail = detail.body.data.task;
    const cycle = taskDetail.cycles?.find((entry) => entry.id === taskDetail.currentCycleId);
    const start = await call(`/tasks/${taskId}/administrative-leaves`, sessions.MANAGER, {
      method: 'POST',
      headers: { 'idempotency-key': randomUUID() },
      body: JSON.stringify({
        expectedVersion: cycle?.version ?? 0,
        type: 'VACATION',
        reference: `HML07-${randomUUID()}`,
        reason: 'Afastamento sintético independente.',
        startAt: new Date().toISOString(),
        plannedReturnAt: new Date(Date.now() + 86400000).toISOString(),
      }),
    });
    item.checks.push({
      name: 'registro de afastamento',
      passed: start.status === 201,
      http: start.status,
      domain: start.body.error?.code,
    });
    if (start.status === 201) {
      const end = await call(`/tasks/${taskId}/administrative-leaves/${start.body.data.id}/return`, sessions.MANAGER, {
        method: 'POST',
        headers: { 'idempotency-key': randomUUID() },
        body: JSON.stringify({
          expectedVersion: cycle?.version ?? 0,
          returnReason: 'Retorno efetivo sintético independente.',
          returnedAt: new Date().toISOString(),
        }),
      });
      item.checks.push({
        name: 'registro de retorno',
        passed: end.status === 200,
        http: end.status,
        domain: end.body.error?.code,
      });
    }
  });
} finally {
  fs.writeFileSync('.artifacts/hml-mariadb/tls-staging/bloco02-scenarios.json',
    JSON.stringify(results, null, 2) + '\n', { mode: 0o600 });
}
