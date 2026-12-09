import assert from 'node:assert/strict';
import fs from 'node:fs';

const base = 'http://127.0.0.1:3011/api/v1';
const credentials = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/tls-staging/SDD-HML-00-acessos-aplicacao.json', 'utf8'));
const report = { database: 'seaf_hml_ref_block02', checks: [] };

function cookies(response) {
  const values = response.headers.getSetCookie?.() ?? [];
  return values.map((value) => value.split(';', 1)[0]).join('; ');
}

async function login(profile) {
  const credential = credentials[profile];
  const response = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: credential.email, password: credential.password }),
  });
  const body = await response.json();
  assert.equal(response.ok, true, `${profile}: login ${response.status}`);
  return { cookie: cookies(response), accessToken: body.data.accessToken, body };
}

async function request(path, session, options = {}) {
  const response = await fetch(base + path, {
    ...options,
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.headers ?? {}),
      ...(session.cookie ? { cookie: session.cookie } : {}),
      ...(session.accessToken ? { authorization: `Bearer ${session.accessToken}` } : {}),
    },
  });
  const body = await response.json();
  return { response, body };
}

const sessions = {};
try {
  for (const profile of ['ADMIN_MASTER', 'SECRETARY', 'MANAGER', 'TECHNICIAN']) {
    sessions[profile] = await login(profile);
    const me = await request('/auth/me', sessions[profile]);
    assert.equal(me.response.ok, true);
    assert.equal(me.body.data.user.role.code, profile);
    report.checks.push({ name: `login e /auth/me ${profile}`, passed: true });
  }

  const adminKanban = await request('/kanban', sessions.ADMIN_MASTER);
  const secretaryKanban = await request('/kanban', sessions.SECRETARY);
  const managerKanban = await request('/kanban', sessions.MANAGER);
  const technicianKanban = await request('/kanban', sessions.TECHNICIAN);
  assert.equal(adminKanban.response.status, 200);
  assert.equal(secretaryKanban.response.status, 200);
  assert.equal(managerKanban.response.status, 200);
  assert.equal(technicianKanban.response.status, 200);
  report.checks.push({ name: 'RBAC Kanban quatro perfis', passed: true });

  const catalog = await request('/process-catalog', sessions.SECRETARY);
  assert.equal(catalog.response.ok, true);
  assert.equal(catalog.body.data.available, true);
  report.checks.push({ name: 'catálogo administrativo via API', passed: true });

  const createCategory = await request('/process-catalog/categories', sessions.SECRETARY, {
    method: 'POST',
    headers: { 'idempotency-key': crypto.randomUUID() },
    body: JSON.stringify({ name: `B02 API Categoria ${crypto.randomUUID()}` }),
  });
  assert.equal(createCategory.response.status, 201);
  const categoryId = createCategory.body.data.id;
  report.checks.push({ name: 'Secretário cria categoria fictícia', passed: true });

  const forbiddenCategory = await request('/process-catalog/categories', sessions.MANAGER, {
    method: 'POST',
    headers: { 'idempotency-key': crypto.randomUUID() },
    body: JSON.stringify({ name: `B02 Categoria Indevida ${crypto.randomUUID()}` }),
  });
  assert.equal(forbiddenCategory.response.status, 403);
  report.checks.push({ name: 'Gestor não cria categoria', passed: true });

  const pendingDeliberations = await request('/tasks/deliberations/pending', sessions.MANAGER);
  assert.equal(pendingDeliberations.response.ok, true);
  report.checks.push({ name: 'consulta de deliberações pendentes', passed: true });

  const diligenceOverview = await request('/tasks/diligences/overview', sessions.MANAGER);
  assert.equal(diligenceOverview.response.ok, true);
  report.checks.push({ name: 'acompanhamento de diligências via API', passed: true });

  const taskItem = managerKanban.body.data?.tasks?.[0] ??
    managerKanban.body.data?.items?.[0] ??
    managerKanban.body.data?.pending?.[0];
  const taskId = taskItem?.id;
  if (taskId) {
    const leaves = await request(`/tasks/${taskId}/administrative-leaves`, sessions.MANAGER);
    assert.equal(leaves.response.ok, true);
    const manifestations = await request(`/tasks/${taskId}/administrative-manifestations`, sessions.MANAGER);
    assert.equal(manifestations.response.ok, true);
    const diligences = await request(`/tasks/${taskId}/diligences`, sessions.MANAGER);
    assert.equal(diligences.response.ok, true);
    report.checks.push({ name: 'painéis administrativos da tarefa via API', passed: true });

    const now = new Date();
    const leave = await request(`/tasks/${taskId}/administrative-leaves`, sessions.MANAGER, {
      method: 'POST',
      headers: { 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({
        expectedVersion: taskItem.cycle?.version ?? 0,
        type: 'VACATION',
        reference: `B02-AFAST-API-${crypto.randomUUID()}`,
        reason: 'Afastamento sintético criado pela homologação funcional.',
        startAt: now.toISOString(),
        plannedReturnAt: new Date(now.getTime() + 86400000).toISOString(),
      }),
    });
    assert.equal(leave.response.status, 201);
    report.checks.push({ name: 'registro real de afastamento sintético via API', passed: true });

    const manifestation = await request(`/tasks/${taskId}/administrative-manifestations`, sessions.MANAGER, {
      method: 'POST',
      headers: { 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({
        expectedVersion: taskItem.cycle?.version ?? 0,
        reference: `B02-MANIFEST-API-${crypto.randomUUID()}`,
        description: 'Manifestação sintética negativa de homologação.',
        occurredAt: now.toISOString(),
      }),
    });
    assert.equal([422, 409].includes(manifestation.response.status), true);
    report.checks.push({ name: 'manifestação sem vínculo processual negada corretamente', passed: true });

    const diligence = await request(`/tasks/${taskId}/diligences`, sessions.MANAGER, {
      method: 'POST',
      headers: { 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({
        expectedVersion: taskItem.cycle?.version ?? 0,
        recipientType: 'EXTERNAL',
        recipientName: 'Destinatário Sintético API',
        details: 'Diligência sintética de homologação.',
      }),
    });
    assert.equal([422, 409].includes(diligence.response.status), true);
    report.checks.push({ name: 'diligência sem vínculo processual negada corretamente', passed: true });
  } else {
    report.checks.push({ name: 'painéis administrativos da tarefa via API', passed: false, detail: 'Nenhuma tarefa encontrada no Kanban' });
  }

  fs.writeFileSync('.artifacts/hml-mariadb/tls-staging/bloco02-api-homologacao.json',
    JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  report.failed = { name: error.name, message: error.message };
  fs.writeFileSync('.artifacts/hml-mariadb/tls-staging/bloco02-api-homologacao.json',
    JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify(report, null, 2));
  process.exitCode = 1;
}
