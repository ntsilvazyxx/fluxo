import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import nodemailer from 'nodemailer';
import request from 'supertest';
import { checkDatabase, createIntegrationApp as createApp, integrationConfig, testDatabase } from '../../testing/integration/context.js';
import { factories, fixtures, runningTaskInput } from '../../testing/integration/fixtures.js';
import { createReminderScheduler } from '../../src/modules/outbox/outbox.scheduler.js';
import { createEmailSender } from '../../src/modules/outbox/outbox.sender.js';
import { createOutboxService } from '../../src/modules/outbox/outbox.service.js';

describe('Bloco 02 — SDDs 04 a 10 no MariaDB real com M22', { skip: process.env.RUN_DATABASE_INTEGRATION !== '1' }, () => {
  let prisma;
  let app;
  let data;
  let backupTech;
  let outsideTech;
  const tokens = {};
  let baseTaskId;
  let processActionId;
  let processTaskId;
  let previousFluxoEnv;

  const call = (role, method, path, body, key = randomUUID()) => {
    const req = request(app)[method](`/api/v1${path}`)
      .set('authorization', `Bearer ${tokens[role]}`)
      .set('idempotency-key', key);
    return body === undefined ? req : req.send(body);
  };

  async function createAcceptedTask(actionId) {
    const created = await call('secretary', 'post', '/tasks', runningTaskInput(data.team.id, data.users.technician.id, {
      title: `Processo HML02 ${data.run} ${randomUUID().slice(0, 8)}`,
      ...(actionId ? { process: { actionId, validityEndsAt: new Date(Date.now() + 864000000).toISOString() } } : {}),
    }));
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const taskId = created.body.data.task.id;
    const detail = await call('secretary', 'get', `/tasks/${taskId}`);
    assert.equal(detail.status, 200);
    const cycle = detail.body.data.task.cycle;
    const accepted = await call('technician', 'post', `/assignments/${cycle.assignment.id}/accept`, { expectedVersion: cycle.version });
    assert.equal(accepted.status, 200);
    return taskId;
  }

  before(async () => {
    ({ prisma } = await testDatabase());
    await checkDatabase(prisma);
    previousFluxoEnv = process.env.FLUXO_ENV;
    process.env.FLUXO_ENV = 'HML';
    data = await fixtures(prisma);
    const f = factories(prisma);
    backupTech = await f.user('TECHNICIAN', data.password, 'backup-tech');
    await prisma.teamMember.create({ data: { id: randomUUID(), teamId: data.team.id, userId: backupTech.id, joinedAt: new Date() } });
    const otherTeam = await f.team('OutraEquipe');
    outsideTech = await f.user('TECHNICIAN', data.password, 'outside-tech');
    await prisma.teamMember.create({ data: { id: randomUUID(), teamId: otherTeam.id, userId: outsideTech.id, joinedAt: new Date() } });

    app = createApp({ prisma, startOutboxWorker: false });
    const accounts = {
      admin: data.users.admin,
      secretary: data.users.secretary,
      manager: data.users.manager,
      technician: data.users.technician,
      outside: outsideTech,
    };
    for (const [role, user] of Object.entries(accounts)) {
      const login = await request(app).post('/api/v1/auth/login').send({ email: user.emailNormalized, password: data.password });
      assert.equal(login.status, 200, `Login falhou para ${role}`);
      tokens[role] = login.body.data.accessToken;
    }

    const created = await call('secretary', 'post', '/tasks', runningTaskInput(data.team.id, data.users.technician.id, {
      title: `Base HML02 ${data.run}`,
    }));
    assert.equal(created.status, 201);
    baseTaskId = created.body.data.task.id;
    const detail = (await call('secretary', 'get', `/tasks/${baseTaskId}`)).body.data.task;
    const accept = await call('technician', 'post', `/assignments/${detail.cycle.assignment.id}/accept`, { expectedVersion: detail.cycle.version });
    assert.equal(accept.status, 200);
  });

  after(async () => {
    if (previousFluxoEnv === undefined) delete process.env.FLUXO_ENV;
    else process.env.FLUXO_ENV = previousFluxoEnv;
    await prisma?.$disconnect();
  });

  it('SDD-HML-04: encaminhamento, complementação, reencaminhamento, decisões, isolamento e auditoria', async () => {
    const path = `/tasks/${baseTaskId}/deliberations`;
    assert.equal((await call('outside', 'get', path)).status, 404);
    const initial = await call('technician', 'get', path);
    assert.equal(initial.status, 200);
    assert.equal(initial.body.data.canRequest, true);
    const { version } = initial.body.data;
    const payload = {
      expectedVersion: version,
      authorityId: data.users.manager.id,
      description: 'Deliberação conectada em seaf_gestao_hml_test.',
      reason: 'Fundamentação sintética de integração.',
    };
    assert.equal((await call('manager', 'post', path, payload)).status, 403);
    const first = await call('technician', 'post', path, payload);
    assert.equal(first.status, 201);
    const firstId = first.body.data.id;
    assert.equal((await call('secretary', 'post', `${path}/${firstId}/decision`, { expectedVersion: version, decision: 'APPROVED', reason: 'Não designado.' })).status, 403);
    assert.equal((await call('manager', 'post', `${path}/${firstId}/decision`, { expectedVersion: version, decision: 'NEEDS_COMPLEMENT', reason: 'Complementar dados.' })).status, 200);
    assert.equal((await call('technician', 'post', `${path}/${firstId}/resubmit`, payload)).status, 200);
    assert.equal((await call('manager', 'post', `${path}/${firstId}/decision`, { expectedVersion: version, decision: 'APPROVED', reason: 'Deferido.' })).status, 200);

    const second = await call('technician', 'post', path, payload);
    assert.equal(second.status, 201);
    const secondId = second.body.data.id;
    assert.equal((await call('manager', 'post', `${path}/${secondId}/decision`, { expectedVersion: version, decision: 'DENIED', reason: 'Indeferido.' })).status, 200);

    const pendingList = await call('manager', 'get', '/tasks/deliberations/pending');
    assert.equal(pendingList.status, 200);
    const history = (await call('technician', 'get', path)).body.data.items;
    assert.deepEqual(
      history.find(({ id }) => id === firstId)?.events.map(({ kind }) => kind),
      ['REQUESTED', 'NEEDS_COMPLEMENT', 'RESUBMITTED', 'APPROVED'],
    );
    const auditCount = await prisma.auditEvent.count({ where: { entityType: 'TaskDeliberation', entityId: { in: [firstId, secondId] } } });
    assert.equal(auditCount, 6);
  });

  it('abre e responde diligência sem classificação e retoma o prazo do ciclo', async () => {
    const taskId = await createAcceptedTask();
    assert.equal(await prisma.taskProcessBinding.findUnique({ where: { taskId } }), null);
    const currentCycle = async () => (await call('manager', 'get', '/tasks/' + taskId)).body.data.task.cycle;
    const initial = await currentCycle();
    const path = '/tasks/' + taskId + '/diligences';
    const details = 'Diligência operacional sem vínculo normativo.';
    const draft = await call('technician', 'post', path, {
      expectedVersion: initial.version, details, recipientType: 'INTERNAL',
      recipientId: data.users.technician.id, recipientName: data.users.technician.name,
    });
    assert.equal(draft.status, 201);
    const rule = await prisma.taskDiligence.findUniqueOrThrow({ where: { id: draft.body.data.id } });
    assert.equal(rule.ruleVersionId, null);
    assert.equal(rule.days, 7);
    assert.equal(rule.unit, 'BUSINESS_DAYS');
    const events = path + '/' + draft.body.data.id + '/events';
    const event = { expectedVersion: initial.version, details, officialReference: 'IT-DIL-UNIVERSAL' };
    assert.equal((await call('manager', 'post', events, { ...event, kind: 'SEND' })).status, 200);
    assert.equal((await call('manager', 'get', path)).body.data.balance.suspended, true);
    await wait(25);
    assert.equal((await call('technician', 'post', events, { ...event, kind: 'RESPOND' })).status, 200);
    assert.equal((await call('manager', 'get', path)).body.data.balance.suspended, false);
    assert.ok(Date.parse((await currentCycle()).executionDeadlineAt) > Date.parse(initial.executionDeadlineAt));
    assert.equal((await call('manager', 'post', events, { ...event, kind: 'CLOSE_MET' })).status, 200);
  });

  it('isola a diligência entre equipes mesmo após mudança de vínculo do destinatário', async () => {
    const taskId = await createAcceptedTask();
    const path = `/tasks/${taskId}/diligences`;
    const cycle = (await call('manager', 'get', `/tasks/${taskId}`)).body.data.task.cycle;
    const body = { expectedVersion: cycle.version, details: 'Solicitação de informações para integração.' };
    const sent = await call('manager', 'post', path, {
      ...body, recipientType: 'INTERNAL', recipientId: outsideTech.id, recipientName: outsideTech.name, sendImmediately: true,
    });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    const id = sent.body.data.id;
    const inboxPath = `/tasks/diligences/inbox/${id}`;
    const events = `${path}/${id}/events`;
    const receipt = { ...body, kind: 'RECEIVE' };
    const response = { ...body, kind: 'RESPOND', officialReference: 'IT-DIL-ENTRE-EQUIPES' };
    const claimedTask = await prisma.task.findUniqueOrThrow({ where: { id: taskId } });
    assert.equal((await call('outside', 'get', `/tasks/${taskId}`)).status, 404);
    assert.equal((await call('outside', 'get', path)).status, 404);
    assert.equal((await call('outside', 'get', `${inboxPath}/attachments/${randomUUID()}`)).status, 404);
    assert.equal((await call('technician', 'get', inboxPath)).status, 404);
    assert.equal((await call('outside', 'get', `/tasks/diligences/inbox/${randomUUID()}`)).status, 404);
    assert.equal((await call('manager', 'post', events, response)).status, 403);
    assert.equal((await call('outside', 'post', events, { ...body, kind: 'CLOSE_MET' })).status, 404);
    assert.equal((await call('manager', 'get', path)).body.data.balance.suspended, true);
    const inbox = await call('outside', 'get', inboxPath);
    assert.equal(inbox.status, 200, JSON.stringify(inbox.body));
    assert.equal(inbox.body.data.canReceive, true);
    assert.equal(inbox.body.data.description, body.details);
    assert.equal(inbox.body.data.task, undefined);
    assert.equal(inbox.body.data.events, undefined);
    const when = new Date();
    await prisma.teamMember.updateMany({ where: { userId: outsideTech.id, leftAt: null }, data: { leftAt: when } });
    assert.equal((await call('outside', 'get', inboxPath)).status, 200);
    const destination = await factories(prisma).team('DestinoDiligencia');
    await prisma.teamMember.create({ data: { id: randomUUID(), teamId: destination.id, userId: outsideTech.id, joinedAt: when } });
    assert.equal((await call('outside', 'get', inboxPath)).status, 200);
    const key = randomUUID();
    const deliveries = await Promise.all([call('outside', 'post', events, receipt, key), call('outside', 'post', events, receipt, key)]);
    assert.ok(deliveries.every(({ status }) => status === 200));
    assert.equal(deliveries[0].body.data.eventId, deliveries[1].body.data.eventId);
    assert.equal((await call('outside', 'post', events, response)).status, 200);
    assert.equal((await call('manager', 'get', path)).body.data.balance.suspended, false);
    assert.equal((await call('manager', 'post', events, { ...body, kind: 'CLOSE_MET' })).status, 200);
    const finalTask = await prisma.task.findUniqueOrThrow({ where: { id: taskId } });
    assert.equal(finalTask.teamId, claimedTask.teamId);
    assert.equal(finalTask.currentCycleId, claimedTask.currentCycleId);
    assert.equal(await prisma.taskAssignment.count({ where: { cycleId: cycle.id, endedAt: null, userId: data.users.technician.id } }), 1);
    assert.equal(await prisma.outboxEvent.count({ where: { eventType: 'DILIGENCE_INBOX_SENT', dedupeKey: `diligence:recipient:${sent.body.data.eventId}` } }), 1);
    const history = await prisma.taskDiligenceEvent.findMany({ where: { diligenceId: id }, select: { kind: true, actorId: true } });
    assert.deepEqual(new Set(history.map(({ kind }) => kind)), new Set(['SEND', 'RECEIVE', 'RESPOND', 'CLOSE_MET']));
    assert.equal(history.length, 4);
    assert.equal(history.find(({ kind }) => kind === 'RESPOND').actorId, outsideTech.id);
  });

  it('rejeita destinatários inativos ou excluídos e permite destinatário ativo sem equipe', async () => {
    const f = factories(prisma);
    const noTeam = await f.user('TECHNICIAN', data.password, 'diligence-no-team');
    const disabled = await f.user('TECHNICIAN', data.password, 'diligence-disabled');
    const deleted = await f.user('TECHNICIAN', data.password, 'diligence-deleted');
    await prisma.user.update({ where: { id: disabled.id }, data: { isActive: false } });
    await prisma.user.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });
    const taskId = await createAcceptedTask();
    const cycle = (await call('manager', 'get', `/tasks/${taskId}`)).body.data.task.cycle;
    const send = (user) => call('manager', 'post', `/tasks/${taskId}/diligences`, {
      expectedVersion: cycle.version, details: 'Solicitação de informações para integração.',
      recipientType: 'INTERNAL', recipientId: user.id, recipientName: user.name, sendImmediately: true,
    });
    assert.equal((await send(disabled)).status, 403);
    assert.equal((await send(deleted)).status, 403);
    assert.equal((await send(noTeam)).status, 201);
  });

  it('SDD-HML-05: catálogo processual, versão fictícia futura, preservação de vínculo e bloqueio normativo', async () => {
    const cat = await call('secretary', 'post', '/process-catalog/categories', { name: `Cat HML02 ${data.run}` });
    assert.equal(cat.status, 201);
    assert.equal((await call('manager', 'post', '/process-catalog/categories', { name: `Fora escopo ${data.run}` })).status, 403);
    const type = await call('secretary', 'post', '/process-catalog/types', { categoryId: cat.body.data.id, name: 'Tipo HML02' });
    assert.equal(type.status, 201);
    const action = await call('secretary', 'post', '/process-catalog/actions', { processTypeId: type.body.data.id, name: 'Ação HML02' });
    assert.equal(action.status, 201);
    processActionId = action.body.data.id;

    const rule = {
      actionId: processActionId,
      analysisDays: 15,
      unit: 'BUSINESS_DAYS',
      startEvent: 'ANALYST_RECEIVED',
      reference: 'Integração Bloco 02',
      justification: 'Regra fictícia de integração.',
      pendingDefinition: null,
      transitionNotes: null,
      suspendOnDispatch: true,
      timeoutPolicy: 'RESUME_ON_CLOSE',
      extensionLimit: 1,
      extensionDays: 2,
      noticeBeforeDays: 2,
      validityLeadDays: 1,
      fictional: true,
      steps: [
        { days: 2, unit: 'BUSINESS_DAYS' },
        { days: 1, unit: 'CALENDAR_DAYS' },
        { days: 3, unit: 'BUSINESS_DAYS' },
      ],
    };
    const draft = await call('secretary', 'post', '/process-catalog/versions', rule);
    assert.equal(draft.status, 201);
    assert.equal(draft.body.data.status, 'DRAFT');
    const draftId = draft.body.data.id;

    assert.equal((await call('secretary', 'post', `/process-catalog/versions/${draftId}/transition`, { action: 'SUBMIT', reason: 'Submissão fictícia.' })).status, 200);
    const effectiveFrom = new Date(Date.now() + 1500);
    assert.equal((await call('secretary', 'post', `/process-catalog/versions/${draftId}/transition`, {
      action: 'APPROVE_FICTIONAL', reason: 'Aprovação fictícia futura.', effectiveFrom: effectiveFrom.toISOString(),
    })).status, 200);
    await wait(Math.max(0, effectiveFrom.getTime() - Date.now()) + 150);

    processTaskId = await createAcceptedTask(processActionId);
    const next = await call('secretary', 'post', '/process-catalog/versions', { ...rule, analysisDays: 18, steps: [] });
    assert.equal(next.status, 201);
    assert.equal(next.body.data.revision, draft.body.data.revision + 1);

    const binding = await prisma.taskProcessBinding.findUnique({ where: { taskId: processTaskId } });
    assert.equal(binding?.ruleVersionId, draftId);
    assert.ok(binding?.analysisStartAt && binding?.originalDeadlineAt);

    // Publicação normativa sem decisão institucional deve continuar bloqueada (409)
    const normative = await call('secretary', 'post', '/process-catalog/versions', { ...rule, fictional: false, pendingDefinition: 'Pendência institucional.' });
    assert.equal(normative.status, 201);
    assert.equal((await call('secretary', 'post', `/process-catalog/versions/${normative.body.data.id}/transition`, { action: 'SUBMIT', reason: 'Teste bloqueio.' })).status, 200);
    assert.equal((await call('secretary', 'post', `/process-catalog/versions/${normative.body.data.id}/transition`, {
      action: 'APPROVE_NORMATIVE', reason: 'Não autorizado.', effectiveFrom: new Date(Date.now() + 86400000).toISOString(),
    })).status, 409);
  });

  it('SDD-HML-06, 07 e 08: diligências 1-3, bloqueio da 4ª, confirmação de recebimento, isolamento do relógio, prorrogação concorrente, redistribuição e devolução sobreposta', async () => {
    assert.ok(processTaskId);
    const path = `/tasks/${processTaskId}/diligences`;
    // Afastamento em tarefa independente não suspende a tarefa processual
    const baseCycle = (await call('manager', 'get', `/tasks/${baseTaskId}`)).body.data.task.cycle;
    const otherLeave = await call('manager', 'post', `/tasks/${baseTaskId}/administrative-leaves`, {
      expectedVersion: baseCycle.version, type: 'VACATION', reference: 'IT-OUTRA',
      reason: 'Afastamento em tarefa independente.', startAt: new Date().toISOString(), plannedReturnAt: new Date(Date.now() + 86400000).toISOString(),
    });
    assert.equal(otherLeave.status, 201);

    const initial = (await call('manager', 'get', path)).body.data;
    assert.equal(initial.max, 3);
    assert.equal(initial.balance.suspended, false);

    const fixture = {
      expectedVersion: initial.version,
      details: 'Diligência de integração.',
      recipientType: 'INTERNAL',
      recipientId: data.users.technician.id,
      recipientName: data.users.technician.name,
    };
    const ids = [];
    for (const pos of [1, 2, 3]) {
      const drafted = await call('technician', 'post', path, fixture);
      assert.equal(drafted.status, 201);
      ids.push(drafted.body.data.id);
      const evPath = `${path}/${drafted.body.data.id}/events`;
      const official = { expectedVersion: initial.version, details: `Evento ${pos}`, officialReference: `IT-DIL-${pos}` };
      const sendKey = randomUUID();
      const sent = await call('manager', 'post', evPath, { ...official, kind: 'SEND' }, sendKey);
      assert.equal(sent.status, 200);
      const replay = await call('manager', 'post', evPath, { ...official, kind: 'SEND' }, sendKey);
      assert.equal(replay.status, 200);
      assert.equal(replay.headers['idempotency-replayed'], 'true');
      assert.equal((await call('manager', 'get', path)).body.data.balance.suspended, true);

      // Sobreposição com afastamento na diligência 1
      let leaveId = null;
      if (pos === 1) {
        const leave = await call('manager', 'post', `/tasks/${processTaskId}/administrative-leaves`, {
          expectedVersion: initial.version, type: 'VACATION', reference: 'IT-OVERLAP',
          reason: 'Afastamento sobreposto.', startAt: new Date().toISOString(), plannedReturnAt: new Date(Date.now() + 86400000).toISOString(),
        });
        assert.equal(leave.status, 201);
        leaveId = leave.body.data.id;
      }

      // HML-08: caixa do destinatário e confirmação autenticada de recebimento
      const inbox = await call('technician', 'get', '/tasks/diligences/inbox');
      assert.equal(inbox.status, 200);
      assert.ok(inbox.body.data.items.some((entry) => entry.id === drafted.body.data.id));
      assert.equal((await call('technician', 'post', evPath, { ...official, kind: 'RECEIVE' })).status, 200);
      assert.equal((await call('technician', 'post', evPath, { ...official, kind: 'RESPOND' })).status, 200);
      if (leaveId) {
        const mid = (await call('manager', 'get', path)).body.data;
        assert.equal(mid.balance.suspended, true);
        assert.deepEqual(mid.validity, initial.validity);
        assert.equal((await call('manager', 'post', `/tasks/${processTaskId}/administrative-leaves/${leaveId}/return`, {
          expectedVersion: initial.version, returnReason: 'Retorno após resposta.', returnedAt: new Date().toISOString(),
        })).status, 200);
      }
      const resumed = (await call('manager', 'get', path)).body.data;
      assert.equal(resumed.balance.suspended, false);
      assert.equal(resumed.balance.remaining, initial.balance.remaining);
      assert.equal(resumed.originalDeadlineAt, initial.originalDeadlineAt);
      assert.equal((await call('manager', 'post', evPath, { ...official, kind: pos === 2 ? 'CLOSE_UNMET' : 'CLOSE_MET' })).status, 200);
    }
    // Bloqueio da 4ª diligência
    assert.equal((await call('technician', 'post', path, fixture)).status, 409);
    // Encerra afastamento da tarefa independente
    assert.equal((await call('manager', 'post', `/tasks/${baseTaskId}/administrative-leaves/${otherLeave.body.data.id}/return`, {
      expectedVersion: baseCycle.version, returnReason: 'Fim do isolamento.', returnedAt: new Date().toISOString(),
    })).status, 200);

    // Prorrogação: limite + concorrência idempotente + bloqueio da 2ª + manifestação independente
    const cycle = (await call('manager', 'get', `/tasks/${processTaskId}`)).body.data.task.cycle;
    const makeExt = (mins, v = cycle.version) => ({
      type: 'EXTENSION', expectedVersion: v, reason: 'Prorrogação sintética.',
      proposedDeadlineAt: new Date(Date.parse(cycle.executionDeadlineAt) + mins * 60000).toISOString(),
    });
    assert.equal((await call('technician', 'post', `/tasks/${processTaskId}/requests`, makeExt(14 * 1440))).status, 409);
    const extKey = randomUUID();
    const extBody = makeExt(60);
    const [r1, r2] = await Promise.all([
      call('technician', 'post', `/tasks/${processTaskId}/requests`, extBody, extKey),
      call('technician', 'post', `/tasks/${processTaskId}/requests`, extBody, extKey),
    ]);
    assert.equal(r1.status, 201);
    assert.equal(r2.status, 201);
    assert.equal(r1.body.data.request.id, r2.body.data.request.id);
    const vBeforeApprove = (await call('manager', 'get', `/tasks/${processTaskId}`)).body.data.task.cycle.version;
    assert.equal((await call('manager', 'post', `/requests/${r1.body.data.request.id}/approve`, { expectedVersion: vBeforeApprove, reason: 'Aprovado.' })).status, 200);
    const approvedCycle = (await call('manager', 'get', `/tasks/${processTaskId}`)).body.data.task.cycle;
    assert.equal((await call('technician', 'post', `/tasks/${processTaskId}/requests`, makeExt(120, approvedCycle.version))).status, 409);
    assert.equal((await call('manager', 'post', `/tasks/${processTaskId}/administrative-manifestations`, {
      expectedVersion: approvedCycle.version, reference: 'IT-MANIF-1', description: 'Manifestação independente.', occurredAt: new Date().toISOString(),
    })).status, 201);
    assert.equal(await prisma.deadlineChange.count({ where: { cycleId: cycle.id, kind: 'EXECUTION_EXTENSION' } }), 1);

    // Redistribuição excepcional sem reinício do prazo
    const beforeReassign = (await call('manager', 'get', `/tasks/${processTaskId}`)).body.data.task.cycle;
    const origBinding = await prisma.taskProcessBinding.findUnique({ where: { taskId: processTaskId } });
    const leaveForReassign = await call('manager', 'post', `/tasks/${processTaskId}/administrative-leaves`, {
      expectedVersion: beforeReassign.version, type: 'VACATION', reference: 'IT-REASSIGN',
      reason: 'Afastamento para redistribuição.', startAt: new Date().toISOString(), plannedReturnAt: new Date(Date.now() + 86400000).toISOString(),
    });
    assert.equal(leaveForReassign.status, 201);
    const reassignPath = `/tasks/${processTaskId}/administrative-leaves/${leaveForReassign.body.data.id}/reassign`;
    assert.equal((await call('manager', 'post', reassignPath, {
      expectedVersion: beforeReassign.version, newUserId: outsideTech.id, risk: 'LEGAL_DEADLINE_RISK',
      reason: 'Fora da equipe.', authorizationReference: 'IT-DESP', restartDeadline: false,
    })).status, 422);
    assert.equal((await call('manager', 'post', reassignPath, {
      expectedVersion: beforeReassign.version, newUserId: backupTech.id, risk: 'LEGAL_DEADLINE_RISK',
      reason: 'Risco comprovado.', authorizationReference: 'IT-DESP', restartDeadline: false,
    })).status, 200);
    const afterReassign = (await call('manager', 'get', `/tasks/${processTaskId}`)).body.data.task.cycle;
    assert.equal(afterReassign.assignment.userId, backupTech.id);
    assert.equal(afterReassign.executionDeadlineAt, beforeReassign.executionDeadlineAt);
    const afterBinding = await prisma.taskProcessBinding.findUnique({ where: { taskId: processTaskId } });
    assert.equal(afterBinding.originalDeadlineAt.toISOString(), origBinding.originalDeadlineAt.toISOString());

    // Devolução aprovada sobreposta ao afastamento
    const retTaskId = await createAcceptedTask(processActionId);
    const retBefore = (await call('manager', 'get', `/tasks/${retTaskId}/diligences`)).body.data;
    const retLeave = await call('manager', 'post', `/tasks/${retTaskId}/administrative-leaves`, {
      expectedVersion: retBefore.version, type: 'VACATION', reference: 'IT-RET',
      reason: 'Afastamento sobreposto à devolução.', startAt: new Date().toISOString(), plannedReturnAt: new Date(Date.now() + 86400000).toISOString(),
    });
    assert.equal(retLeave.status, 201);
    const retReq = await call('technician', 'post', `/tasks/${retTaskId}/requests`, {
      expectedVersion: retBefore.version, type: 'RETURN', reason: 'Devolução sintética.',
    });
    assert.equal(retReq.status, 201);
    const retV = (await call('manager', 'get', `/tasks/${retTaskId}/diligences`)).body.data.version;
    assert.equal((await call('manager', 'post', `/requests/${retReq.body.data.request.id}/approve`, { expectedVersion: retV, reason: 'Aprovada.' })).status, 200);
    const retSusp = (await call('manager', 'get', `/tasks/${retTaskId}/diligences`)).body.data;
    assert.equal(retSusp.balance.suspended, true);
    assert.equal((await call('manager', 'post', `/tasks/${retTaskId}/administrative-leaves/${retLeave.body.data.id}/return`, {
      expectedVersion: retSusp.version, returnReason: 'Fim do impedimento.', returnedAt: new Date().toISOString(),
    })).status, 200);
    const retResumed = (await call('manager', 'get', `/tasks/${retTaskId}/diligences`)).body.data;
    assert.equal(retResumed.balance.suspended, false);
    assert.equal(retResumed.balance.remaining, retBefore.balance.remaining);
  });

  it('SDD-HML-08, 09 e 10: e-mail simulado, vencimento/escalonamento, deduplicação, descarte de aviso obsoleto, Kanban, dashboard e indicadores administrativos', async () => {
    assert.ok(processActionId);
    // HML-08: recuperação de senha com transporte simulado (sem SMTP real) e e-mail simulado desativado
    await prisma.user.update({
      where: { id: data.users.technician.id },
      data: { recoveryEmailVerified: data.users.technician.emailNormalized, recoveryEmailVerifiedAt: new Date() },
    });
    const forgot = await request(app).post('/api/v1/auth/password/forgot').send({ email: data.users.technician.emailNormalized });
    assert.equal(forgot.status, 202);
    const resetRecord = await prisma.passwordResetToken.findFirstOrThrow({ where: { userId: data.users.technician.id, usedAt: null }, orderBy: { createdAt: 'desc' } });
    const matchingRecovery = await prisma.outboxEvent.findUniqueOrThrow({ where: { dedupeKey: `password-reset:${resetRecord.id}` } });
    const simulatedMessages = [];
    const jsonTransport = nodemailer.createTransport({ jsonTransport: true });
    const recoveryConfig = integrationConfig();
    const simulatedSender = createEmailSender({
      config: { ...recoveryConfig, mailEnabled: true },
      transport: { async sendMail(options) { const r = await jsonTransport.sendMail(options); simulatedMessages.push(JSON.parse(r.message)); return r; } },
    });
    const recoveryOutbox = createOutboxService({ emailSender: simulatedSender, config: recoveryConfig });
    await recoveryOutbox.processEvent(prisma, matchingRecovery);
    assert.equal(simulatedMessages.length, 1);
    const outboxService = createOutboxService({
      emailSender: createEmailSender({ config: { ...recoveryConfig, mailEnabled: false } }),
      config: recoveryConfig,
    });

    // HML-09 + HML-10: diligências vencidas (intermediária e última), deduplicação, descarte obsoleto e indicadores no Kanban/Dashboard
    const escTaskId = await createAcceptedTask(processActionId);
    const escPath = `/tasks/${escTaskId}/diligences`;
    const delibCreated = await call('technician', 'post', `/tasks/${escTaskId}/deliberations`, {
      expectedVersion: (await call('manager', 'get', escPath)).body.data.version,
      authorityId: data.users.manager.id,
      description: 'Deliberação pendente para indicador do Kanban.',
      reason: 'Validação HML-10.',
    });
    assert.equal(delibCreated.status, 201);

    const scopedPrisma = prisma.$extends({
      query: {
        taskDiligence: {
          findMany({ args, query }) {
            return query({ ...args, where: { ...args.where, taskId: escTaskId } });
          },
        },
      },
    });
    const scheduler = createReminderScheduler({ prisma: scopedPrisma });
    const past = new Date(Date.now() - 3600_000);

    for (const pos of [1, 2, 3]) {
      const currentV = (await call('manager', 'get', escPath)).body.data.version;
      const draft = await call('manager', 'post', escPath, {
        expectedVersion: currentV, details: `Escalonamento ${pos}`, recipientType: 'INTERNAL',
        recipientId: data.users.technician.id, recipientName: data.users.technician.name,
      });
      assert.equal(draft.status, 201);
      const dilId = draft.body.data.id;
      const evPath = `${escPath}/${dilId}/events`;
      assert.equal((await call('manager', 'post', evPath, { expectedVersion: currentV, kind: 'SEND', details: 'Envio', officialReference: `IT-ESC-${pos}` })).status, 200);
      await prisma.taskDiligence.update({ where: { id: dilId }, data: { dueAt: past } });

      // HML-10: Kanban reflete deliberationPending e estado da diligência vencida (intermediária suspensa vs última não suspensa)
      const board = await call('manager', 'get', `/kanban?search=${data.run}&pageSize=100`);
      assert.equal(board.status, 200);
      const card = board.body.data.tasks.find((t) => t.id === escTaskId);
      assert.ok(card, 'Tarefa processual deve aparecer no Kanban');
      assert.equal(card.deliberationPending, true);
      assert.equal(card.diligence?.ordinal, pos);
      assert.equal(card.diligence?.overdue, true);
      assert.equal(card.diligence?.suspended, pos !== 3);

      // HML-09: agendamento sem duplicidade e notificação interna sem duplicata
      const expectedType = pos === 3 ? 'DILIGENCE_LAST_OVERDUE' : 'DILIGENCE_INTERMEDIATE_OVERDUE';
      const firstRun = await scheduler.scheduleDiligenceReminders();
      assert.equal(firstRun.length, 1);
      assert.equal(firstRun[0].eventType, expectedType);
      const secondRun = await scheduler.scheduleDiligenceReminders();
      assert.equal(secondRun.length, 0);

      const outboxRows = await prisma.outboxEvent.findMany({ where: { eventType: expectedType } });
      const ev = outboxRows.find((r) => r.payloadJson?.diligenceId === dilId);
      assert.ok(ev, `Outbox ${expectedType} ausente`);

      if (pos === 1) {
        // Processar duas vezes -> exatamente 1 notificação por destinatário (manager + technician)
        await outboxService.processEvent(prisma, ev);
        await outboxService.processEvent(prisma, ev);
        const notifs = await prisma.notification.findMany({ where: { entityId: escTaskId, type: expectedType } });
        assert.equal(notifs.length, 2);
      }
      if (pos === 2) {
        // Encerrar antes de processar -> aviso obsoleto descartado com zero notificações
        assert.equal((await call('manager', 'post', evPath, { expectedVersion: currentV, kind: 'CLOSE_UNMET', details: 'Encerramento prévio' })).status, 200);
        const beforeCount = await prisma.notification.count({ where: { entityId: escTaskId, type: expectedType } });
        await outboxService.processEvent(prisma, ev);
        const afterCount = await prisma.notification.count({ where: { entityId: escTaskId, type: expectedType } });
        assert.equal(afterCount, beforeCount);
        continue;
      }
      assert.equal((await call('manager', 'post', evPath, { expectedVersion: currentV, kind: 'CLOSE_UNMET', details: 'Encerramento' })).status, 200);
    }

    // Dashboard e overview de diligências com 21 migrações
    const dash = await call('manager', 'get', '/dashboard');
    assert.equal(dash.status, 200);
    const overview = await call('manager', 'get', '/tasks/diligences/overview');
    assert.equal(overview.status, 200);
    assert.ok(Array.isArray(overview.body.data.items));
  });
});
