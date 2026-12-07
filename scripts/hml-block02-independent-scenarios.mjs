import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import mariadb from 'mariadb';
import { buildDatabaseConnection } from '../backend/src/infrastructure/database/connection-policy.js';
import { createPrismaClient } from '../backend/src/infrastructure/database/prisma.js';
import { createReminderScheduler } from '../backend/src/modules/outbox/outbox.scheduler.js';

const base = 'http://127.0.0.1:3011/api/v1';
const credentials = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/tls-staging/bloco02-scenarios-fixture.json', 'utf8'));
const results = [];
const resultFile = `.artifacts/hml-mariadb/tls-staging/bloco02-scenarios-${randomUUID()}.json`;
const ca = '.artifacts/hml-mariadb/tls-staging/ca.pem';
const runtime = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/tls-staging/bloco02-runtime-v2.json', 'utf8'));

async function login(profile) {
  const response = await fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: credentials[profile].email, password: credentials[profile].password }),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(`${profile}: ${response.status} ${body.error?.code}`);
  return { accessToken: body.data.accessToken, userId: body.data.user.id };
}

async function call(path, session, options = {}) {
  const response = await fetch(base + path, {
    ...options,
    headers: {
      ...(typeof options.body === 'string' ? { 'content-type': 'application/json' } : {}),
      authorization: `Bearer ${session.accessToken}`,
      ...(options.headers ?? {}),
    },
  });
  const body = await response.json();
  return { status: response.status, body, replayed: response.headers.get('idempotency-replayed') === 'true' };
}

async function post(item, name, path, session, input, expected, key = randomUUID()) {
  const result = await call(path, session, {
    method: 'POST', headers: { 'idempotency-key': key }, body: JSON.stringify(input),
  });
  item.checks.push({ name, passed: result.status === expected, http: result.status, domain: result.body.error?.code });
  assert.equal(result.status, expected);
  return { ...result.body.data, replayed: result.replayed };
}

async function stageAttachment(item, session) {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  const form = new FormData();
  form.append('attachment', new Blob([png], { type: 'image/png' }), `fixture-${randomUUID()}.png`);
  const result = await call('/task-uploads/staged', session, { method: 'POST', body: form });
  item.checks.push({ name: 'upload examinado', passed: result.status === 201, http: result.status, domain: result.body.error?.code });
  assert.equal(result.status, 201);
  return result.body.data.id;
}

async function scenario(id, name, run) {
  const item = { id, name, status: 'pending', checks: [] };
  try {
    await run(item);
    item.status = item.checks.length && item.checks.every((check) => check.passed) ? 'aprovado' : 'reprovado';
  } catch (error) {
    item.status = 'reprovado';
    item.error = { name: error.name, message: String(error.message).slice(0, 500) };
  }
  results.push(item);
  console.log(JSON.stringify(item));
}

const sessions = {};
let db;
try {
  assert.match(runtime.user, /^seaf_hml_ref_app(?:_v2)?$/);
  db = await mariadb.createConnection({
    ...buildDatabaseConnection(`mysql://${encodeURIComponent(runtime.user)}:${encodeURIComponent(runtime.password)}@127.0.0.1:3307/seaf_hml_ref_block02`,
      { DB_TRANSPORT: 'tls', DB_TLS_CA_FILE: ca }),
    multipleStatements: false,
  });
  const [identity] = await db.query('SELECT DATABASE() schemaName, @@server_id serverId, @@port port');
  assert.equal(identity.schemaName, 'seaf_hml_ref_block02');
  assert.equal(Number(identity.serverId), 330700);
  assert.equal(Number(identity.port), 3307);

  for (const profile of ['ADMIN_MASTER', 'SECRETARY', 'MANAGER', 'TECHNICIAN', 'OUTSIDE']) {
    const [fixture] = await db.query(`SELECT u.id FROM users u JOIN roles r ON r.id=u.roleId
      WHERE u.emailNormalized=? AND r.code=? AND u.isActive=1 AND u.deletedAt IS NULL`,
    [credentials[profile].email, profile === 'OUTSIDE' ? 'TECHNICIAN' : profile]);
    assert.ok(fixture, `Fixture exclusiva ausente: ${profile}`);
    sessions[profile] = await login(profile);
    assert.ok(sessions[profile].userId === fixture.id, `Identidade de API divergente: ${profile}`);
  }

  const [pair] = await db.query(`SELECT tm.teamId, technician.id technicianId
    FROM team_managers tm
    JOIN team_members mt ON mt.teamId=tm.teamId AND mt.leftAt IS NULL
    JOIN users technician ON technician.id=mt.userId
    JOIN roles tr ON tr.id=technician.roleId
    WHERE tr.code='TECHNICIAN'
      AND technician.id=? AND tm.userId=?
      AND tm.endedAt IS NULL ORDER BY tm.teamId LIMIT 1`, [sessions.TECHNICIAN.userId, sessions.MANAGER.userId]);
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
  const acceptanceCycle = taskDetail.cycle;
  const assignmentId = acceptanceCycle?.assignment?.id;
  const acceptanceVersion = acceptanceCycle?.version;
  if (!assignmentId || acceptanceCycle.assignment.userId !== pair.technicianId) throw new Error('Task fixture missing assignment');
  const accepted = await call(`/assignments/${assignmentId}/accept`, sessions.TECHNICIAN, {
    method: 'POST',
    headers: { 'idempotency-key': randomUUID() },
    body: JSON.stringify({ expectedVersion: acceptanceVersion }),
  });
  if (![200, 201].includes(accepted.status)) {
    throw new Error(`Acceptance fixture ${accepted.status} ${accepted.body.error?.code}`);
  }
  await scenario('HML04-DEL-001', 'Encaminhamento, complementação e decisões', async (item) => {
    const path = `/tasks/${taskId}/deliberations`;
    const technician = sessions.TECHNICIAN;
    const manager = sessions.MANAGER;
    const initial = await call(path, technician);
    assert.equal(initial.status, 200);
    const { canRequest, version, authorities } = initial.body.data;
    assert.equal(canRequest, true);
    assert.ok(authorities.some(({ id }) => id === manager.userId));
    const respond = (suffix, session, input, expected, name) => post(item, name, path + suffix, session, {
      expectedVersion: version, reason: 'Fundamentação sintética da campanha.', ...input,
    }, expected);
    const request = { authorityId: manager.userId, description: 'Deliberação sintética da campanha.' };
    await respond('', manager, request, 403, 'Gestor não solicita em nome do Técnico');
    const first = await respond('', technician, request, 201, 'Técnico encaminha');
    await respond(`/${first.id}/decision`, sessions.SECRETARY, { decision: 'APPROVED' }, 403, 'Autoridade não designada é recusada');
    await respond(`/${first.id}/decision`, manager, { decision: 'NEEDS_COMPLEMENT' }, 200, 'Gestor solicita complemento');
    await respond(`/${first.id}/resubmit`, technician, request, 200, 'Técnico reencaminha');
    await respond(`/${first.id}/decision`, manager, { decision: 'APPROVED' }, 200, 'Gestor defere');
    const second = await respond('', technician, request, 201, 'Novo encaminhamento');
    await respond(`/${second.id}/decision`, manager, { decision: 'DENIED' }, 200, 'Gestor indefere');
    const history = await call(path, technician);
    assert.equal(history.status, 200);
    const firstEvents = history.body.data.items.find(({ id }) => id === first.id)?.events;
    assert.deepEqual(firstEvents?.map(({ kind }) => kind), ['REQUESTED', 'NEEDS_COMPLEMENT', 'RESUBMITTED', 'APPROVED']);
    const [audit] = await db.query(`SELECT COUNT(*) n FROM audit_events
      WHERE entityType='TaskDeliberation' AND entityId IN (?, ?)`, [first.id, second.id]);
    assert.equal(Number(audit.n), 6);
    item.checks.push({ name: 'histórico e auditoria', passed: true });
  });

  await scenario('HML04-DEL-002', 'Anexo e isolamento entre equipes', async (item) => {
    const path = `/tasks/${taskId}/deliberations`;
    const technician = sessions.TECHNICIAN;
    const unrelated = await call(path, sessions.OUTSIDE);
    assert.equal(unrelated.status, 404);
    item.checks.push({ name: 'Técnico de outra equipe recebe 404', passed: true });
    const version = (await call(path, technician)).body.data.version;
    const stagedId = await stageAttachment(item, technician);
    const result = await post(item, 'Solicitação com anexo', path, technician, {
      expectedVersion: version, authorityId: sessions.MANAGER.userId, stagedIds: [stagedId],
      description: 'Deliberação com anexo sintético.', reason: 'Teste de vínculo do anexo.',
    }, 201);
    const detail = await call(path, technician);
    const event = detail.body.data.items.find(({ id }) => id === result.id)?.events[0];
    assert.equal(event?.attachments.length, 1);
    item.checks.push({ name: 'Anexo publicado no evento', passed: true });
  });

  const createProcessTask = async (item, actionId) => {
    const secretary = sessions.SECRETARY;
    const task = await post(item, 'Cria tarefa com vínculo processual', '/tasks', secretary, {
      teamId: pair.teamId, userId: pair.technicianId, title: `Processo fictício ${randomUUID()}`,
      description: 'Fixture exclusiva da campanha do Bloco 02.', acceptanceDurationMinutes: 60,
      executionDurationMinutes: 1440, process: { actionId, validityEndsAt: new Date(Date.now() + 864000000).toISOString() },
    }, 201);
    const id = task.task.id;
    const detail = await call(`/tasks/${id}`, secretary);
    const cycle = detail.body.data.task.cycle;
    await post(item, 'Inicia a análise no aceite', `/assignments/${cycle.assignment.id}/accept`, sessions.TECHNICIAN,
      { expectedVersion: cycle.version }, 200);
    return id;
  };
  let processTaskId;
  let processActionId;
  await scenario('HML05-CAT-001', 'Versionamento fictício e preservação da regra vinculada', async (item) => {
    const suffix = randomUUID();
    const secretary = sessions.SECRETARY;
    const catalog = (name, path, input, expected = 201, actor = secretary) =>
      post(item, name, '/process-catalog' + path, actor, input, expected);
    const category = await catalog('Secretário cria categoria', '/categories', { name: `Categoria HML ${suffix}` });
    await catalog('Gestor não edita catálogo', '/categories', { name: `Categoria fora do escopo ${suffix}` }, 403, sessions.MANAGER);
    const type = await catalog('Cria tipo de processo', '/types', { categoryId: category.id, name: 'Tipo sintético' });
    const action = await catalog('Cria ação', '/actions', { processTypeId: type.id, name: 'Ação sintética' });
    const unit = 'BUSINESS_DAYS';
    const rule = {
      actionId: action.id, analysisDays: 15, unit, startEvent: 'ANALYST_RECEIVED',
      reference: 'Campanha sintética Bloco 02', justification: 'Regra fictícia para testar versões.',
      pendingDefinition: null, transitionNotes: null, suspendOnDispatch: true, timeoutPolicy: 'RESUME_ON_CLOSE',
      extensionLimit: 1, extensionDays: 2, noticeBeforeDays: 2, validityLeadDays: 1, fictional: true,
      steps: [{ days: 2, unit }, { days: 1, unit: 'CALENDAR_DAYS' }, { days: 3, unit }],
    };
    const draft = await catalog('Cria rascunho', '/versions', rule);
    assert.equal(draft.status, 'DRAFT');
    const reason = 'Versão exclusivamente fictícia.';
    await catalog('Submete rascunho', `/versions/${draft.id}/transition`, { action: 'SUBMIT', reason }, 200);
    const starts = new Date(Date.now() + 2000);
    await catalog('Aprova versão fictícia futura', `/versions/${draft.id}/transition`, {
      action: 'APPROVE_FICTIONAL', reason, effectiveFrom: starts.toISOString(),
    }, 200);
    await wait(Math.max(0, starts.getTime() - Date.now()) + 100);
    processTaskId = await createProcessTask(item, action.id);
    processActionId = action.id;
    const next = await catalog('Cria revisão independente', '/versions', { ...rule, analysisDays: 18, steps: [] });
    assert.equal(next.revision, draft.revision + 1);
    const [binding] = await db.query('SELECT ruleVersionId, analysisStartAt, originalDeadlineAt FROM task_process_bindings WHERE taskId=?', [processTaskId]);
    assert.equal(binding.ruleVersionId, draft.id);
    assert.ok(binding.analysisStartAt && binding.originalDeadlineAt);
    const [audit] = await db.query("SELECT COUNT(*) n FROM audit_events WHERE action='PROCESS_CATALOG_CHANGED' AND entityId IN (?,?)", [draft.id, next.id]);
    assert.equal(Number(audit.n), 4);
    item.checks.push({ name: 'Vínculo histórico, calendário e auditoria', passed: true });
    const normative = await catalog('Cria rascunho para verificar o bloqueio normativo', '/versions',
      { ...rule, fictional: false, pendingDefinition: 'Aguardando decisão institucional.' });
    await catalog('Submete o rascunho bloqueado', `/versions/${normative.id}/transition`, { action: 'SUBMIT', reason }, 200);
    await catalog('Recusa publicação normativa sem autorização', `/versions/${normative.id}/transition`, {
      action: 'APPROVE_NORMATIVE', reason, effectiveFrom: new Date(Date.now() + 86400000).toISOString(),
    }, 409);
  });

  await scenario('HML06-DIL-001', 'Sequência parametrizada e eventos de diligência', async (item) => {
    const overview = await call('/tasks/diligences/overview', sessions.MANAGER);
    item.checks.push({
      name: 'acompanhamento de diligências',
      passed: overview.status === 200,
      http: overview.status,
      domain: overview.body.error?.code,
    });
    assert.equal(overview.status, 200);
    assert.ok(processTaskId, 'Tarefa processual indisponível');
    const path = `/tasks/${processTaskId}/diligences`;
    const manager = sessions.MANAGER;
    const technician = sessions.TECHNICIAN;
    const otherLeavePath = `/tasks/${taskId}/administrative-leaves`;
    const otherCycle = (await call(`/tasks/${taskId}`, manager)).body.data.task.cycle;
    const otherLeave = await post(item, 'Abre afastamento em tarefa independente', otherLeavePath, manager, {
      expectedVersion: otherCycle.version, type: 'VACATION', reference: 'HML-OUTRA-TAREFA',
      reason: 'Este afastamento pertence a uma tarefa independente.',
      startAt: new Date().toISOString(), plannedReturnAt: new Date(Date.now() + 86400000).toISOString(),
    }, 201);
    const initial = (await call(path, manager)).body.data;
    assert.equal(initial.max, 3);
    assert.equal(initial.balance.suspended, false, 'Afastamento de outra tarefa não pode suspender este relógio.');
    const fixture = { expectedVersion: initial.version, details: 'Diligência fictícia da campanha.', recipientType: 'INTERNAL',
      recipientId: technician.userId, recipientName: 'Técnico fictício' };
    const ids = [];
    for (const position of [1, 2, 3]) {
      const stagedIds = position === 1 ? [await stageAttachment(item, technician)] : [];
      const drafted = await post(item, `Rascunho ${position}`, path, technician, { ...fixture, stagedIds }, 201);
      ids.push(drafted.id);
      const eventPath = `${path}/${drafted.id}/events`;
      const official = { expectedVersion: initial.version, details: 'Evento sintético registrado.', officialReference: `HML-DIL-${position}` };
      const send = { ...official, kind: 'SEND' };
      const key = randomUUID();
      await post(item, `Envio ${position}`, eventPath, manager, send, 200, key);
      const replay = await post(item, `Reenvio idempotente ${position}`, eventPath, manager, send, 200, key);
      assert.equal(replay.replayed, true);
      const active = (await call(path, manager)).body.data;
      assert.equal(active.balance.suspended, true);
      const leavePath = `/tasks/${processTaskId}/administrative-leaves`;
      const leave = position === 1 ? await post(item, 'Afastamento sobreposto à diligência', leavePath, manager, {
        expectedVersion: initial.version, type: 'VACATION', reference: 'HML-SOBREPOSICAO',
        reason: 'Afastamento fictício sobreposto à diligência.',
        startAt: new Date().toISOString(), plannedReturnAt: new Date(Date.now() + 86400000).toISOString(),
      }, 201) : null;
      await post(item, `Recebimento ${position}`, eventPath, technician, { ...official, kind: 'RECEIVE' }, 200);
      const responseAttachments = position === 1 ? [await stageAttachment(item, technician)] : [];
      await post(item, `Resposta ${position}`, eventPath, technician, { ...official, kind: 'RESPOND', stagedIds: responseAttachments }, 200);
      if (leave) {
        const stillSuspended = (await call(path, manager)).body.data;
        assert.equal(stillSuspended.balance.suspended, true);
        assert.deepEqual(stillSuspended.validity, initial.validity);
        await post(item, 'Retorna após encerrar o último impedimento', `${leavePath}/${leave.id}/return`, manager, {
          expectedVersion: initial.version, returnReason: 'Retorno fictício após a resposta.',
          returnedAt: new Date().toISOString(),
        }, 200);
      }
      const resumed = (await call(path, manager)).body.data;
      if (resumed.balance.suspended) {
        const record = resumed.items.find(({ id }) => id === drafted.id);
        item.checks.push({
          name: 'Relógio permaneceu suspenso após encerrar os impedimentos', passed: false,
          observer: new Date().toISOString(), suspensionEnd: record?.suspendUntil, dueAt: record?.dueAt,
        });
      }
      assert.equal(resumed.balance.suspended, false, `O relógio deve retomar após o último impedimento da diligência ${position}.`);
      assert.equal(resumed.balance.remaining, initial.balance.remaining, 'A retomada deve preservar o saldo.');
      assert.equal(resumed.originalDeadlineAt, initial.originalDeadlineAt);
      await post(item, `Encerramento ${position}`, eventPath, manager, { ...official, kind: position === 2 ? 'CLOSE_UNMET' : 'CLOSE_MET' }, 200);
    }
    await post(item, 'Bloqueia quarta diligência', path, technician, fixture, 409);
    const history = (await call(path, manager)).body.data;
    const relevant = history.items.filter(({ id }) => ids.includes(id)).sort((left, right) => left.ordinal - right.ordinal);
    assert.deepEqual(relevant.map(({ days, unit }) => [days, unit]), [[2, 'BUSINESS_DAYS'], [1, 'CALENDAR_DAYS'], [3, 'BUSINESS_DAYS']]);
    assert.ok(relevant.every(({ events }) => events.length === 5));
    assert.equal(relevant[0].events.find(({ kind }) => kind === 'DRAFTED')?.attachments.length, 1);
    assert.equal(relevant[0].events.find(({ kind }) => kind === 'RESPOND')?.attachments.length, 1);
    const [audit] = await db.query("SELECT COUNT(*) n FROM audit_events WHERE entityType='TaskDiligence' AND entityId IN (?,?,?)", ids);
    assert.equal(Number(audit.n), 15);
    item.checks.push({ name: 'Histórico único, auditoria, saldo e parametrização', passed: true });
    await post(item, 'Encerra o afastamento da tarefa independente', `${otherLeavePath}/${otherLeave.id}/return`, manager, {
      expectedVersion: otherCycle.version, returnReason: 'Fim do cenário de isolamento de relógio.',
      returnedAt: new Date().toISOString(),
    }, 200);
  });

  await scenario('HML06-DIL-002', 'Vencimento e escalonamento no MariaDB', async (item) => {
    assert.ok(processActionId, 'Regra fictícia indisponível');
    const scheduledTaskId = await createProcessTask(item, processActionId);
    const path = `/tasks/${scheduledTaskId}/diligences`;
    const manager = sessions.MANAGER;
    const detail = (await call(path, manager)).body.data;
    const prisma = createPrismaClient();
    const scopedPrisma = prisma.$extends({ query: { taskDiligence: {
      findMany({ args, query }) {
        return query({ ...args, where: { ...args.where, taskId: scheduledTaskId } });
      },
    } } });
    try {
      const scheduler = createReminderScheduler({ prisma: scopedPrisma });
      for (const position of [1, 2, 3]) {
        const draft = await post(item, `Abre diligência de teste ${position}`, path, manager, {
          expectedVersion: detail.version, details: 'Fixture exclusiva para testar o vencimento.',
          recipientType: 'INTERNAL', recipientId: sessions.TECHNICIAN.userId, recipientName: 'Técnico fictício',
        }, 201);
        const endpoint = `${path}/${draft.id}/events`;
        const common = { expectedVersion: detail.version, details: 'Teste controlado de vencimento e escalonamento.' };
        const sent = await post(item, `Envia diligência de teste ${position}`, endpoint, manager, {
          ...common, kind: 'SEND', officialReference: `HML-VENCIMENTO-${position}`,
        }, 200);
        assert.equal(draft.id, sent.id);
        await db.query('UPDATE task_diligences SET dueAt=suspendFrom WHERE taskId=? AND id=?', [scheduledTaskId, sent.id]);
        const overdue = (await call(path, manager)).body.data;
        assert.equal(overdue.items.find(({ id }) => id === sent.id)?.overdue, true);
        assert.equal(overdue.balance.suspended, position !== 3);
        const kind = position === 3 ? 'DILIGENCE_LAST_OVERDUE' : 'DILIGENCE_INTERMEDIATE_OVERDUE';
        await scheduler.scheduleDiligenceReminders();
        await scheduler.scheduleDiligenceReminders();
        const [event] = await db.query(`SELECT COUNT(*) n FROM outbox_events
          WHERE eventType=? AND JSON_UNQUOTE(JSON_EXTRACT(payloadJson,'$.diligenceId'))=?`, [kind, sent.id]);
        assert.equal(Number(event.n), 1);
        item.checks.push({ name: `Vencimento e aviso único ${position}`, passed: true });
        await post(item, `Encerra diligência vencida ${position}`, endpoint, manager, { ...common, kind: 'CLOSE_UNMET' }, 200);
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  await scenario('HML07-CLOCK-001', 'Limites de prorrogação, concorrência e vigência', async (item) => {
    assert.ok(processTaskId, 'Tarefa processual indisponível');
    const path = `/tasks/${processTaskId}`;
    const manager = sessions.MANAGER;
    const technician = sessions.TECHNICIAN;
    const getCycle = async () => {
      const detail = await call(path, manager);
      assert.equal(detail.status, 200);
      return detail.body.data.task.cycle;
    };
    const cycle = await getCycle();
    const proposal = (minutes, expectedVersion = cycle.version) => ({
      type: 'EXTENSION', expectedVersion, reason: 'Prorrogação sintética da campanha.',
      proposedDeadlineAt: new Date(Date.parse(cycle.executionDeadlineAt) + minutes * 60000).toISOString(),
    });
    await post(item, 'Recusa adicional superior a dois dias úteis', path + '/requests', technician, proposal(14 * 1440), 409);
    const submit = proposal(60);
    const idempotencyKey = randomUUID();
    const pending = await Promise.all([
      post(item, 'Registra pedido dentro do limite', path + '/requests', technician, submit, 201, idempotencyKey),
      post(item, 'Repete pedido concorrente', path + '/requests', technician, submit, 201, idempotencyKey),
    ]);
    assert.equal(pending[0].request.id, pending[1].request.id);
    assert.deepEqual(pending.map(({ replayed }) => replayed).sort(), [false, true]);
    const decisionVersion = (await getCycle()).version;
    await post(item, 'Gestor aprova o pedido único', `/requests/${pending[0].request.id}/approve`, manager, {
      expectedVersion: decisionVersion, reason: 'Decisão sintética dentro do limite.',
    }, 200);
    const approved = await getCycle();
    assert.equal(approved.executionDeadlineAt, submit.proposedDeadlineAt);
    await post(item, 'Recusa segunda prorrogação', path + '/requests', technician, proposal(120, approved.version), 409);
    await post(item, 'Registra manifestação independente da prorrogação', path + '/administrative-manifestations', manager, {
      expectedVersion: approved.version, reference: 'HML-MANIFESTACAO-SINTETICA',
      description: 'Registro fictício de manifestação para conferir a trilha.',
      occurredAt: new Date().toISOString(),
    }, 201);
    const [count] = await db.query("SELECT COUNT(*) n FROM deadline_changes WHERE cycleId=? AND kind='EXECUTION_EXTENSION'", [cycle.id]);
    assert.equal(Number(count.n), 1);
    item.checks.push({ name: 'Histórico com uma prorrogação', passed: true });
  });

  await scenario('HML07-LEAVE-001', 'Afastamento e retorno efetivo', async (item) => {
    const detail = await call(`/tasks/${taskId}`, sessions.MANAGER);
    const taskDetail = detail.body.data.task;
    const cycle = taskDetail.cycle;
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
  await scenario('HML07-LEAVE-002', 'Redistribuição excepcional preserva o prazo original', async (item) => {
    assert.ok(processTaskId, 'Tarefa processual indisponível');
    const manager = sessions.MANAGER;
    const path = `/tasks/${processTaskId}`;
    const before = (await call(path, manager)).body.data.task.cycle;
    const [binding] = await db.query('SELECT CAST(originalDeadlineAt AS CHAR) deadline FROM task_process_bindings WHERE taskId=?', [processTaskId]);
    const leave = await post(item, 'Registra afastamento para redistribuição', path + '/administrative-leaves', manager, {
      expectedVersion: before.version, type: 'VACATION', reference: 'HML-REDISTRIBUICAO',
      reason: 'Janela excepcional fictícia.', startAt: new Date().toISOString(),
      plannedReturnAt: new Date(Date.now() + 86400000).toISOString(),
    }, 201);
    const reassignment = {
      expectedVersion: before.version, risk: 'LEGAL_DEADLINE_RISK', reason: 'Risco fictício demonstrado.',
      authorizationReference: 'HML-DESPACHO-SINTETICO', restartDeadline: false,
    };
    const route = `${path}/administrative-leaves/${leave.id}/reassign`;
    await post(item, 'Recusa substituto de outra equipe', route, manager, {
      ...reassignment, newUserId: sessions.OUTSIDE.userId,
    }, 422);
    await post(item, 'Redistribui com autorização e sem reinício', route, manager, {
      ...reassignment, newUserId: credentials.BACKUP.id,
    }, 200);
    const after = (await call(path, manager)).body.data.task.cycle;
    assert.equal(after.assignment.userId, credentials.BACKUP.id);
    assert.equal(after.executionDeadlineAt, before.executionDeadlineAt);
    const [saved] = await db.query('SELECT CAST(originalDeadlineAt AS CHAR) deadline FROM task_process_bindings WHERE taskId=?', [processTaskId]);
    assert.equal(saved.deadline, binding.deadline);
    item.checks.push({ name: 'Prazo operacional e administrativo preservados', passed: true });
  });

  await scenario('HML07-RETURN-001', 'Devolução aprovada sobreposta ao afastamento', async (item) => {
    assert.ok(processActionId, 'Regra fictícia indisponível');
    const id = await createProcessTask(item, processActionId);
    const path = `/tasks/${id}`;
    const manager = sessions.MANAGER;
    const snapshot = async () => (await call(path + '/diligences', manager)).body.data;
    const before = await snapshot();
    const leavePath = path + '/administrative-leaves';
    const leave = await post(item, 'Inicia impedimento administrativo', leavePath, manager, {
      expectedVersion: before.version, type: 'VACATION', reference: 'HML-DEVOLUCAO-SOBREPOSTA',
      reason: 'Afastamento fictício para conferência da devolução.',
      startAt: new Date().toISOString(), plannedReturnAt: new Date(Date.now() + 86400000).toISOString(),
    }, 201);
    const { request } = await post(item, 'Técnico solicita devolução', path + '/requests', sessions.TECHNICIAN, {
      expectedVersion: before.version, type: 'RETURN', reason: 'Devolução fictícia com período sobreposto.',
    }, 201);
    const reviewing = await snapshot();
    await post(item, 'Gestor aprova devolução', `/requests/${request.id}/approve`, manager, {
      expectedVersion: reviewing.version, reason: 'Aprovação de devolução fictícia.',
    }, 200);
    const suspended = await snapshot();
    assert.equal(suspended.balance.suspended, true);
    await post(item, 'Encerra o último impedimento da tarefa', `${leavePath}/${leave.id}/return`, manager, {
      expectedVersion: suspended.version, returnReason: 'Retorno fictício depois da devolução.',
      returnedAt: new Date().toISOString(),
    }, 200);
    const resumed = await snapshot();
    assert.equal(resumed.balance.suspended, false);
    assert.equal(resumed.balance.remaining, before.balance.remaining);
    assert.equal(resumed.originalDeadlineAt, before.originalDeadlineAt);
    assert.deepEqual(resumed.validity, before.validity);
    item.checks.push({ name: 'Saldo, marco original e vigência preservados', passed: true });
  });
} finally {
  if (db) await db.end();
  fs.writeFileSync(resultFile, JSON.stringify(results, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
}
if (!results.length || results.some(({ status }) => status !== 'aprovado')) process.exitCode = 1;
