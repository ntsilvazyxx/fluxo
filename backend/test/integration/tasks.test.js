import { createOutboxService } from '../../src/modules/outbox/outbox.service.js';
import { runningTaskInput } from '../../testing/integration/fixtures.js';
import { ISOLATED_TEST_V21_DATABASE, ISOLATED_TEST_V22_DATABASE } from '../../scripts/integration-guard.js';
import assert from 'node:assert/strict';import { randomBytes, randomUUID}from'node:crypto';import{after,before,describe,it}from'node:test';import request from'supertest';import { createIntegrationApp as createApp } from '../../testing/integration/context.js';import { createIntegrationPrisma as createPrismaClient } from '../../testing/integration/context.js';import{hashPassword}from'../../src/shared/security/password.js';
const suite=process.env.RUN_DATABASE_INTEGRATION==='1'?describe:describe.skip;const password=randomBytes(24).toString('base64url');const config={corsOrigins:['http://localhost:5173'],jwtAccessSecret:'integration-secret-at-least-thirty-two-characters',accessTokenTtlSeconds:900,refreshTokenTtlDays:1,passwordResetTtlMinutes:30,loginWindowMinutes:15,loginMaxAttempts:100,cookieSecure:false,adminTaskCreationEnabled:true};
suite('tarefas e Kanban no MariaDB real',()=>{let prisma,app,roles,admin,secretary,manager,tech,other,team,foreignTeam,adminToken,secretaryToken,managerToken,techToken,otherToken;
const user=async(role,name)=>prisma.user.create({data:{id:randomUUID(),name,emailNormalized:`${randomUUID()}@fase3.test`,passwordHash:await hashPassword(password),roleId:roles[role].id}});
const token=async(u)=>(await request(app).post('/api/v1/auth/login').send({ email: u.emailNormalized, password })).body.data.accessToken;
const createCalendar=async(t,actor)=>{const calendar=await prisma.workCalendar.create({data:{id:randomUUID(),teamId:t.id,timezone:'America/Cuiaba'}});await prisma.team.update({where:{id:t.id},data:{calendarId:calendar.id}});const version=await prisma.calendarVersion.create({data:{id:randomUUID(),calendarId:calendar.id,versionNumber:1,effectiveFrom:new Date('2026-01-01'),publishedAt:new Date(),createdById:actor.id}});await prisma.workCalendar.update({where:{id:calendar.id},data:{activeVersionId:version.id}})};
const createTask=async(title=`Tarefa ${randomUUID()}`)=>{const r=await request(app).post('/api/v1/tasks').set('authorization',`Bearer ${managerToken}`).set('idempotency-key',randomUUID()).send({userId:tech.id,acceptanceDurationMinutes:60,executionDurationMinutes:1440,teamId:team.id,title,description:'Descrição operacional suficiente',priority:'HIGH'});assert.equal(r.status,201,JSON.stringify(r.body));return r.body.data.task};
const assign=async(task,userId=tech.id)=>request(app).post(`/api/v1/tasks/${task.id}/assignments`).set('authorization',`Bearer ${managerToken}`).set('idempotency-key',randomUUID()).send({userId,acceptanceDurationMinutes:60,executionDurationMinutes:1440,expectedVersion:task.cycle.version,reason:'Nova atribuicao sintetica para testar controle concorrente'});
before(async()=>{prisma=await createPrismaClient(process.env.TEST_DATABASE_URL,{connectionLimit:15});roles=Object.fromEntries((await prisma.role.findMany()).map(r=>[r.code,r]));[admin,secretary,manager,tech,other]=await Promise.all([user('ADMIN_MASTER','Admin Kanban'),user('SECRETARY','Secretario Kanban'),user('MANAGER','Gestor Kanban'),user('TECHNICIAN','Tecnico Kanban'),user('TECHNICIAN','Tecnico Externo')]);[team,foreignTeam]=await Promise.all([prisma.team.create({data:{id:randomUUID(),name:`Equipe Kanban ${randomUUID()}`}}),prisma.team.create({data:{id:randomUUID(),name:`Equipe externa ${randomUUID()}`}})]);await Promise.all([prisma.teamManager.create({data:{id:randomUUID(),teamId:team.id,userId:manager.id,assignedAt:new Date()}}),prisma.teamMember.create({data:{id:randomUUID(),teamId:team.id,userId:tech.id,joinedAt:new Date()}}),prisma.teamMember.create({data:{id:randomUUID(),teamId:foreignTeam.id,userId:other.id,joinedAt:new Date()}})]);await createCalendar(team,manager);app=createApp({prisma,config,passwordResetNotifier:async()=>{}});[adminToken,secretaryToken,managerToken,techToken,otherToken]=await Promise.all([token(admin),token(secretary),token(manager),token(tech),token(other)])});after(async()=>prisma.$disconnect());
it('Bloco 01: inclui, edita e remove links com auditoria, isolamento e idempotência', {
  skip: !['seaf_gestao_hml_test', ISOLATED_TEST_V21_DATABASE, ISOLATED_TEST_V22_DATABASE].includes(process.env.INTEGRATION_DATABASE_NAME),
}, async () => {
  const auth = (req, bearer = managerToken) => req.set('authorization', `Bearer ${bearer}`);
  const submitted = { ...runningTaskInput(team.id, tech.id), links: ['https://exemplo.org/um', 'http://exemplo.org/dois'], sigadocProcessNumber: 'FLUXO-TESTE-01', sigadocProcessLink: 'https://sigadoc.exemplo.invalid/1' };
  const created = await auth(request(app).post('/api/v1/tasks')).set('idempotency-key', randomUUID()).send(submitted);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const task = created.body.data.task;
  const path = `/api/v1/tasks/${task.id}/links`;
  const listed = await auth(request(app).get(path), techToken);
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.body.data.links.map(({ url }) => url).sort(), [...submitted.links].sort());
  assert.equal((await auth(request(app).get(path), otherToken)).status, 404);
  const write = (req, body, bearer = managerToken, key = randomUUID()) => auth(req, bearer).set('idempotency-key', key).send(body);
  assert.equal((await write(request(app).post(path), { url: 'javascript:alert(1)' })).status, 400);
  assert.equal((await write(request(app).post(path), { url: 'https://exemplo.org/fora' }, secretaryToken)).status, 403);
  const key = randomUUID();
  const add = () => write(request(app).post(path), { url: 'https://exemplo.org/tres' }, managerToken, key);
  const results = await Promise.all([add(), add()]);
  assert.deepEqual(results.map(({ status }) => status), [201, 201]);
  assert.equal(results.filter(({ headers }) => headers['idempotency-replayed'] === 'true').length, 1);
  const linkId = results[0].body.data.link.id;
  assert.equal(results[1].body.data.link.id, linkId);
  const linkPath = `${path}/${linkId}`;
  const update = await write(request(app).patch(linkPath), { url: 'https://exemplo.org/atualizado' });
  assert.equal(update.status, 200);
  assert.equal(update.body.data.link.url, 'https://exemplo.org/atualizado');
  assert.equal((await write(request(app).delete(linkPath), {})).status, 200);
  assert.equal(await prisma.taskLink.count({ where: { taskId: task.id } }), 2);
  assert.equal(await prisma.auditEvent.count({ where: { entityType: 'TaskLink', entityId: linkId } }), 3);
  const unchanged = await auth(request(app).get(`/api/v1/tasks/${task.id}`));
  assert.equal(unchanged.body.data.task.cycle.version, task.cycle.version);
  assert.equal(unchanged.body.data.task.cycle.status, task.cycle.status);
  assert.equal(unchanged.body.data.task.cycle.acceptanceDeadlineAt, task.cycle.acceptanceDeadlineAt);
  assert.equal(unchanged.body.data.task.sigadocProcessLink, task.sigadocProcessLink);
  const board = await auth(request(app).get('/api/v1/kanban?teamId=' + team.id));
  assert.equal(board.body.data.tasks.find(({ id }) => id === task.id).linkCount, 2);
  const cancelled = await write(request(app).post(`/api/v1/tasks/${task.id}/cancel`), {
    expectedVersion: task.cycle.version, reason: 'Encerramento da tarefa sintética de links',
  });
  assert.equal(cancelled.status, 200);
  assert.equal((await write(request(app).post(path), { url: 'https://exemplo.org/encerrado' })).status, 409);
});

it('Bloco 01: alerta de carga entre cinco e seis sem duplicar o evento', async () => {
  const assignee = await user('TECHNICIAN', 'Carga Bloco 01');
  await prisma.teamMember.create({ data: { id: randomUUID(), teamId: team.id, userId: assignee.id, joinedAt: new Date() } });
  const auth = (req, bearer = managerToken) => req.set('authorization', `Bearer ${bearer}`);
  const payload = runningTaskInput(team.id, assignee.id);
  const create = (key = randomUUID()) => auth(request(app).post('/api/v1/tasks')).set('idempotency-key', key).send(payload);
  const read = async () => {
    const result = await auth(request(app).get(`/api/v1/tasks/eligible-assignees?teamId=${team.id}`));
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return result.body.data.users.find(({ id }) => id === assignee.id);
  };
  const firstFive = [];
  for (let index = 0; index < 5; index++) {
    const result = await create();
    assert.equal(result.status, 201);
    firstFive.push(result.body.data.task);
  }
  const five = await read();
  assert.deepEqual(Object.keys(five).sort(), ['activeCount', 'id', 'isActive', 'name', 'overloaded', 'role']);
  assert.deepEqual([five.activeCount, five.overloaded], [5, false]);
  const key = randomUUID();
  const sixth = await create(key);
  assert.equal(sixth.status, 201);
  assert.equal((await create(key)).headers['idempotency-replayed'], 'true');
  const six = await read();
  assert.deepEqual([six.activeCount, six.overloaded], [6, true]);
  const task = sixth.body.data.task;
  const sameAssignee = await assign(task, assignee.id);
  assert.equal(sameAssignee.status, 200, JSON.stringify(sameAssignee.body));
  assert.equal((await read()).activeCount, 6);
  const distinctEvents = await prisma.outboxEvent.findMany({ where: {
    eventType: 'TASK_ASSIGNEE_OVERLOADED', dedupeKey: { startsWith: `task:${task.id}:` },
  } });
  assert.equal(distinctEvents.length, 2);
  assert.equal(new Set(distinctEvents.map(({ payloadJson }) => payloadJson.assignmentId)).size, 2);
  const notifier = createOutboxService({ emailSender: { send: async () => assert.fail('Alerta de carga é interno') } });
  await notifier.processEvent(prisma, distinctEvents[0]);
  await notifier.processEvent(prisma, distinctEvents[0]);
  const notifications = await prisma.notification.findMany({
    where: { entityId: task.id, type: 'TASK_ASSIGNEE_OVERLOADED' }, select: { userId: true },
  });
  assert.deepEqual(notifications, [{ userId: manager.id }]);
  assert.equal((await assign(sameAssignee.body.data.task, tech.id)).status, 200);
  const afterReassignment = await read();
  assert.deepEqual([afterReassignment.activeCount, afterReassignment.overloaded], [5, false]);
  assert.equal(await prisma.outboxEvent.count({ where: {
    eventType: 'TASK_ASSIGNEE_OVERLOADED',
    dedupeKey: { startsWith: `task:${task.id}:` },
  } }), 2);
  assert.equal((await auth(request(app).get(`/api/v1/tasks/eligible-assignees?teamId=${foreignTeam.id}`))).status, 404);
  const cancelled = firstFive[0];
  assert.equal((await auth(request(app).post('/api/v1/tasks/' + cancelled.id + '/cancel')).set('idempotency-key', randomUUID())
    .send({ expectedVersion: cancelled.cycle.version, reason: 'Cancelamento de teste da carga ativa' })).status, 200);
  assert.equal((await read()).activeCount, 4);
  const assigneeToken = await token(assignee);
  const completing = firstFive[1];
  const started = await auth(request(app).post('/api/v1/assignments/' + completing.cycle.assignment.id + '/accept'), assigneeToken)
    .set('idempotency-key', randomUUID()).send({ expectedVersion: completing.cycle.version });
  assert.equal(started.status, 200);
  assert.equal((await read()).activeCount, 4);
  assert.equal((await auth(request(app).post('/api/v1/tasks/' + completing.id + '/complete'), assigneeToken)
    .set('idempotency-key', randomUUID()).send({
      expectedVersion: started.body.data.task.cycle.version, completionText: 'Tarefa fictícia concluída para validar contagem',
    })).status, 200);
  assert.equal((await read()).activeCount, 3);
});

it('limita criação de Gestor às equipes geridas',async()=>{const ok=await createTask('Relatório de gestão');assert.equal(ok.cycle.status,'AWAITING_ACCEPTANCE');assert.equal(ok.cycle.assignment.userId,tech.id);const denied=await request(app).post('/api/v1/tasks').set('authorization',`Bearer ${managerToken}`).set('idempotency-key',randomUUID()).send({userId:other.id,acceptanceDurationMinutes:60,executionDurationMinutes:1440,teamId:foreignTeam.id,title:'Fora do escopo',description:'Não deve ser criada',priority:'NORMAL'});assert.equal(denied.status,404)});
it('permite Secretário global e exige justificativa do ADMIN MASTER',async()=>{const payload={userId:other.id,acceptanceDurationMinutes:60,executionDurationMinutes:1440,teamId:foreignTeam.id,title:'Tarefa global autorizada',description:'Criada globalmente pelo Secretário',priority:'NORMAL'};assert.equal((await request(app).post('/api/v1/tasks').set('authorization',`Bearer ${secretaryToken}`).set('idempotency-key',randomUUID()).send(payload)).status,201);assert.equal((await request(app).post('/api/v1/tasks').set('authorization',`Bearer ${adminToken}`).set('idempotency-key',randomUUID()).send(payload)).status,422);assert.equal((await request(app).post('/api/v1/tasks').set('authorization',`Bearer ${adminToken}`).set('idempotency-key',randomUUID()).send({...payload,title:'Intervenção excepcional',reason:'Intervenção administrativa expressamente autorizada'})).status,201)});
it('usa CAS na edição e registra auditoria',async()=>{const task=await createTask();const payload={title:'Título revisado com controle',expectedVersion:0,reason:'Adequação do escopo solicitada pela gestão'};const updated=await request(app).patch(`/api/v1/tasks/${task.id}`).set('authorization',`Bearer ${managerToken}`).send(payload);assert.equal(updated.status,200);assert.equal(updated.body.data.task.cycle.version,1);assert.equal((await request(app).patch(`/api/v1/tasks/${task.id}`).set('authorization',`Bearer ${managerToken}`).send(payload)).status,409);assert.ok(await prisma.auditEvent.findFirst({where:{entityId:task.cycle.id,action:'TASK_EDITED'}}))});
it('impede duas atribuições atuais sob concorrência',async()=>{const task=await createTask();const make=(id)=>request(app).post(`/api/v1/tasks/${task.id}/assignments`).set('authorization',`Bearer ${managerToken}`).set('idempotency-key',id).send({userId:tech.id,acceptanceDurationMinutes:60,executionDurationMinutes:1440,expectedVersion:0,reason:'Reatribuicoes concorrentes da mesma tarefa'});const results=await Promise.all([make(randomUUID()),make(randomUUID())]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(await prisma.taskAssignment.count({where:{cycleId:task.cycle.id,endedAt:null}}),1)});
it('isola tarefas e filtros por responsável/equipe',async()=>{const task=await createTask('Pesquisa isolada fase três');const assigned=await assign(task);assert.equal(assigned.status,200);assert.equal((await request(app).get(`/api/v1/tasks/${task.id}`).set('authorization',`Bearer ${otherToken}`)).status,404);const mine=await request(app).get(`/api/v1/my-tasks?responsibleId=${tech.id}&priority=HIGH`).set('authorization',`Bearer ${techToken}`);assert.equal(mine.status,200);assert.ok(mine.body.data.tasks.some(t=>t.id===task.id));const tampered=await request(app).get(`/api/v1/tasks?responsibleId=${other.id}`).set('authorization',`Bearer ${techToken}`);assert.equal(tampered.status,200);assert.equal(tampered.body.data.tasks.length,0)});
it('serializa aceite versus reatribuição',async()=>{const task=await createTask();const assigned=(await assign(task)).body.data.task;const assignmentId=assigned.cycle.assignment.id;const accept=request(app).post(`/api/v1/assignments/${assignmentId}/accept`).set('authorization',`Bearer ${techToken}`).set('idempotency-key',randomUUID()).send({expectedVersion:assigned.cycle.version});const reassign=request(app).post(`/api/v1/tasks/${task.id}/assignments`).set('authorization',`Bearer ${managerToken}`).set('idempotency-key',randomUUID()).send({userId:tech.id,acceptanceDurationMinutes:60,executionDurationMinutes:1440,expectedVersion:assigned.cycle.version,reason:'Reorganização operacional necessária'});const results=await Promise.all([accept,reassign]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409])});
it('rejeição encerra atribuição, limpa prazo e preserva motivo',async()=>{const task=await createTask();const assigned=(await assign(task)).body.data.task;const r=await request(app).post(`/api/v1/assignments/${assigned.cycle.assignment.id}/reject`).set('authorization',`Bearer ${techToken}`).set('idempotency-key',randomUUID()).send({expectedVersion:assigned.cycle.version,reason:'Não possuo competência técnica para esta entrega'});assert.equal(r.status,200);assert.equal(r.body.data.task.cycle.status,'PENDING');assert.equal(r.body.data.task.cycle.deadlineAt,null)});
it('serializa conclusão versus cancelamento e proíbe conclusão alheia',async()=>{const task=await createTask();const assigned=(await assign(task)).body.data.task;const accepted=(await request(app).post(`/api/v1/assignments/${assigned.cycle.assignment.id}/accept`).set('authorization',`Bearer ${techToken}`).set('idempotency-key',randomUUID()).send({expectedVersion:assigned.cycle.version})).body.data.task;const forbidden=await request(app).post(`/api/v1/tasks/${task.id}/complete`).set('authorization',`Bearer ${otherToken}`).set('idempotency-key',randomUUID()).send({expectedVersion:accepted.cycle.version,completionText:'Resultado indevido não autorizado'});assert.equal(forbidden.status,409);const complete=request(app).post(`/api/v1/tasks/${task.id}/complete`).set('authorization',`Bearer ${techToken}`).set('idempotency-key',randomUUID()).send({expectedVersion:accepted.cycle.version,completionText:'Relatório final revisado e entregue'});const cancel=request(app).post(`/api/v1/tasks/${task.id}/cancel`).set('authorization',`Bearer ${managerToken}`).set('idempotency-key',randomUUID()).send({expectedVersion:accepted.cycle.version,reason:'Mudança institucional devidamente registrada'});const results=await Promise.all([complete,cancel]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409])});
it('replay idempotente devolve a mesma tarefa sem duplicar',async()=>{const idempotency=randomUUID(),payload=runningTaskInput(team.id,tech.id);const make=()=>request(app).post('/api/v1/tasks').set('authorization',`Bearer ${managerToken}`).set('idempotency-key',idempotency).send(payload);const first=await make(),second=await make();assert.equal(first.status,201);assert.equal(second.status,201);assert.equal(second.headers['idempotency-replayed'],'true');assert.equal(first.body.data.task.id,second.body.data.task.id)});
it('somente o criador original pode editar ou cancelar a tarefa (403 para não criadores)',async()=>{
  const task = await createTask('Tarefa de Autoria Estrita');
  // Criada por manager (managerToken).
  // 1. Secretário tenta editar: 403 FORBIDDEN
  const editBySecretary = await request(app).patch(`/api/v1/tasks/${task.id}`).set('authorization',`Bearer ${secretaryToken}`).send({
    title: 'Tentativa indevida de edição',
    expectedVersion: task.cycle.version,
    reason: 'Alteração por secretário não criador',
  });
  assert.equal(editBySecretary.status, 403);
  assert.equal(editBySecretary.body.error?.code, 'FORBIDDEN');

  // 2. Secretário tenta cancelar: 403 FORBIDDEN
  const cancelBySecretary = await request(app).post(`/api/v1/tasks/${task.id}/cancel`).set('authorization',`Bearer ${secretaryToken}`).set('idempotency-key',randomUUID()).send({
    expectedVersion: task.cycle.version,
    reason: 'Tentativa indevida de cancelamento',
  });
  assert.equal(cancelBySecretary.status, 403);
  assert.equal(cancelBySecretary.body.error?.code, 'FORBIDDEN');

  // 3. Técnico responsável tenta cancelar: 403 FORBIDDEN
  const cancelByTech = await request(app).post(`/api/v1/tasks/${task.id}/cancel`).set('authorization',`Bearer ${techToken}`).set('idempotency-key',randomUUID()).send({
    expectedVersion: task.cycle.version,
    reason: 'Técnico tentando cancelar',
  });
  assert.equal(cancelByTech.status, 403);

  // 4. Criador original (managerToken) consegue editar com sucesso
  const editByCreator = await request(app).patch(`/api/v1/tasks/${task.id}`).set('authorization',`Bearer ${managerToken}`).send({
    title: 'Título atualizado pelo criador',
    expectedVersion: task.cycle.version,
    reason: 'Atualização autorizada pelo criador original',
  });
  assert.equal(editByCreator.status, 200);
  assert.equal(editByCreator.body.data.task.cycle.title, 'Título atualizado pelo criador');

  // 5. Criador original consegue cancelar com sucesso
  const cancelByCreator = await request(app).post(`/api/v1/tasks/${task.id}/cancel`).set('authorization',`Bearer ${managerToken}`).set('idempotency-key',randomUUID()).send({
    expectedVersion: editByCreator.body.data.task.cycle.version,
    reason: 'Cancelamento autorizado pelo criador original',
  });
  assert.equal(cancelByCreator.status, 200);
  assert.equal(cancelByCreator.body.data.task.cycle.status, 'CANCELLED');
});
});
