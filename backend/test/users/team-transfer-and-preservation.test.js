import assert from 'node:assert/strict';
import test from 'node:test';
import { createUserService } from '../../src/modules/users/user.service.js';
import { createTaskService, scopeWhere } from '../../src/modules/tasks/task.service.js';
import { canAdminOpenDiligence } from '../../src/config/features.js';

function createInMemoryPrisma() {
  const roles = new Map([
    ['ADMIN_MASTER', { id: 'role-admin', code: 'ADMIN_MASTER', label: 'ADMIN_MASTER' }],
    ['SECRETARY', { id: 'role-sec', code: 'SECRETARY', label: 'Secretário' }],
    ['MANAGER', { id: 'role-mgr', code: 'MANAGER', label: 'Gestor' }],
    ['TECHNICIAN', { id: 'role-tech', code: 'TECHNICIAN', label: 'Técnico' }],
  ]);
  const state = {
    users: [],
    teams: [
      { id: 'team-a', name: 'Equipe A', isActive: true, version: 0, createdAt: new Date(), updatedAt: new Date() },
      { id: 'team-b', name: 'Equipe B', isActive: true, version: 0, createdAt: new Date(), updatedAt: new Date() },
      { id: 'team-inactive', name: 'Equipe Inativa', isActive: false, version: 0, createdAt: new Date(), updatedAt: new Date() },
    ],
    teamMembers: [],
    teamManagers: [],
    sessions: [],
    auditEvents: [],
    taskAssignments: [],
    taskDiligences: [],
    taskRequests: [],
    tasks: [],
  };

  const hydrateUser = (u) => {
    if (!u) return null;
    const role = [...roles.values()].find((r) => r.id === u.roleId);
    const memberships = state.teamMembers
      .filter((m) => m.userId === u.id)
      .map((m) => ({ ...m, team: state.teams.find((t) => t.id === m.teamId) }))
      .sort((a, b) => b.joinedAt - a.joinedAt);
    const managedTeams = state.teamManagers
      .filter((m) => m.userId === u.id)
      .map((m) => ({ ...m, team: state.teams.find((t) => t.id === m.teamId) }))
      .sort((a, b) => b.assignedAt - a.assignedAt);
    return { ...u, role, memberships, managedTeams };
  };

  const tx = {
    $queryRaw: async () => [{ id: 'locked' }],
    role: { findUnique: async ({ where }) => roles.get(where.code) ?? null },
    team: {
      findFirst: async ({ where }) => state.teams.find((t) => t.id === where.id && (where.isActive === undefined || t.isActive === where.isActive)) ?? null,
      findUnique: async ({ where }) => state.teams.find((t) => t.id === where.id) ?? null,
    },
    user: {
      findMany: async ({ where }) => {
        return state.users
          .filter((u) => {
            if (where.deletedAt === null && u.deletedAt !== null) return false;
            if (where.isActive !== undefined && u.isActive !== where.isActive) return false;
            if (where.OR) {
              return where.OR.some((cond) => {
                if (cond.memberships?.some) {
                  const s = cond.memberships.some;
                  return state.teamMembers.some((m) => m.userId === u.id && m.teamId === s.teamId && (s.leftAt === null ? m.leftAt === null : true));
                }
                if (cond.managedTeams?.some) {
                  const s = cond.managedTeams.some;
                  return state.teamManagers.some((m) => m.userId === u.id && m.teamId === s.teamId && (s.endedAt === null ? m.endedAt === null : true));
                }
                return false;
              });
            }
            return true;
          })
          .map(hydrateUser);
      },
      findFirst: async ({ where }) => {
        const u = state.users.find((x) => x.id === where.id && (where.deletedAt === undefined || x.deletedAt === where.deletedAt) && (where.isActive === undefined || x.isActive === where.isActive));
        if (!u) return null;
        const h = hydrateUser(u);
        if (where.OR) {
          const ok = where.OR.some((cond) => {
            if (cond.memberships?.some) {
              const s = cond.memberships.some;
              return state.teamMembers.some((m) => m.userId === u.id && m.teamId === s.teamId && m.leftAt === null);
            }
            if (cond.managedTeams?.some) {
              const s = cond.managedTeams.some;
              return state.teamManagers.some((m) => m.userId === u.id && m.teamId === s.teamId && m.endedAt === null);
            }
            return false;
          });
          if (!ok) return null;
        }
        return h;
      },
      findUnique: async ({ where }) => hydrateUser(state.users.find((x) => x.id === where.id) ?? null),
      create: async ({ data }) => {
        const row = { ...data, isActive: data.isActive ?? true, deletedAt: null, version: 0, createdAt: new Date(), updatedAt: new Date() };
        state.users.push(row);
        return hydrateUser(row);
      },
    },
    teamMember: {
      findMany: async ({ where }) => state.teamMembers.filter((m) => (!where.userId || m.userId === where.userId) && (where.leftAt === null ? m.leftAt === null : true)),
      findFirst: async ({ where }) => state.teamMembers.find((m) =>
        (!where.teamId || m.teamId === where.teamId) &&
        (!where.userId || m.userId === where.userId) &&
        (where.leftAt === null ? m.leftAt === null : true) &&
        (!where.id?.not || m.id !== where.id.not)
      ) ?? null,
      create: async ({ data }) => {
        const row = { ...data, leftAt: null, createdAt: new Date() };
        state.teamMembers.push(row);
        return row;
      },
      update: async ({ where, data }) => {
        const idx = state.teamMembers.findIndex((m) => m.id === where.id);
        state.teamMembers[idx] = { ...state.teamMembers[idx], ...data };
        return state.teamMembers[idx];
      },
    },
    teamManager: {
      findMany: async ({ where }) => state.teamManagers.filter((m) => (!where.userId || m.userId === where.userId) && (where.endedAt === null ? m.endedAt === null : true)),
      findFirst: async ({ where }) => state.teamManagers.find((m) =>
        (!where.teamId || m.teamId === where.teamId) &&
        (!where.userId || m.userId === where.userId) &&
        (where.endedAt === null ? m.endedAt === null : true) &&
        (!where.id?.not || m.id !== where.id.not)
      ) ?? null,
      count: async ({ where }) => state.teamManagers.filter((m) =>
        m.teamId === where.teamId &&
        (where.endedAt === null ? m.endedAt === null : true) &&
        (!where.userId?.not || m.userId !== where.userId.not)
      ).length,
      create: async ({ data }) => {
        const row = { ...data, endedAt: null, createdAt: new Date() };
        state.teamManagers.push(row);
        return row;
      },
      update: async ({ where, data }) => {
        const idx = state.teamManagers.findIndex((m) => m.id === where.id);
        state.teamManagers[idx] = { ...state.teamManagers[idx], ...data };
        return state.teamManagers[idx];
      },
    },
    userSession: {
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const s of state.sessions) {
          if (s.userId === where.userId && s.revokedAt === null) {
            Object.assign(s, data);
            count += 1;
          }
        }
        return { count };
      },
    },
    auditEvent: {
      create: async ({ data }) => {
        state.auditEvents.push(data);
        return data;
      },
    },
    taskAssignment: {
      count: async ({ where }) => state.taskAssignments.filter((a) => {
        if (a.userId !== where.userId) return false;
        if (where.endedAt === null && a.endedAt !== null) return false;
        if (where.endReason && a.endReason !== where.endReason) return false;
        if (where.cycle?.status && a.cycleStatus !== where.cycle.status) return false;
        return true;
      }).length,
      groupBy: async () => [],
    },
    taskDiligence: {
      count: async ({ where }) => state.taskDiligences.filter((d) =>
        where.status.in.includes(d.status) && d.assigneeId === where.cycle.assignments.some.userId,
      ).length,
    },
    taskRequest: {
      count: async ({ where }) => state.taskRequests.filter((r) => {
        if (r.status !== where.status) return false;
        if (where.cycle?.task?.teamId) return r.teamId === where.cycle.task.teamId;
        if (where.cycle?.assignments?.some?.userId) return r.assigneeId === where.cycle.assignments.some.userId;
        return true;
      }).length,
    },
  };

  return {
    state,
    prisma: {
      ...tx,
      $transaction: async (fn) => fn(tx),
    },
  };
}

const makeReq = (actor, correlationId = 'corr-1') => ({ auth: actor, correlationId });

test('cadastro de usuário com e sem equipe, vínculo único, múltiplos vínculos, transferência atômica, retorno e preservação', async () => {
  const { prisma, state } = createInMemoryPrisma();
  const userService = createUserService({ prisma });
  const taskService = createTaskService({ prisma });
  const adminActor = { userId: 'admin-1', roleCode: 'ADMIN_MASTER' };
  const adminReq = makeReq(adminActor);

  // 1. Cadastrar usuário sem equipe
  const sec = await userService.create(adminReq, {
    name: 'Secretário Teste',
    email: 'sec@seaf.gov.br',
    password: 'Password1234!',
    roleCode: 'SECRETARY',
  });
  assert.equal(sec.teamLinks.active.length, 0);

  // 2. Cadastrar técnico já vinculado à Equipe A
  const tech = await userService.create(adminReq, {
    name: 'Técnico Teste',
    email: 'tech@seaf.gov.br',
    password: 'Password1234!',
    roleCode: 'TECHNICIAN',
    teamId: 'team-a',
    teamLinkKind: 'member',
  });
  assert.equal(tech.teamLinks.active.length, 1);
  assert.equal(tech.teamLinks.active[0].teamId, 'team-a');

  // 3. Bloqueia vínculo gerencial para usuário não Gestor
  await assert.rejects(
    () => userService.create(adminReq, {
      name: 'Inválido',
      email: 'inv@seaf.gov.br',
      password: 'Password1234!',
      roleCode: 'TECHNICIAN',
      teamId: 'team-a',
      teamLinkKind: 'manager',
    }),
    { code: 'INVALID_MANAGER_ROLE' },
  );

  // 4. Bloqueia equipe inativa
  await assert.rejects(
    () => userService.addTeamLink(adminReq, tech.id, { teamId: 'team-inactive', kind: 'member' }),
    { code: 'TEAM_INACTIVE' },
  );

  // 5. Bloqueia vínculo duplicado na mesma equipe
  await assert.rejects(
    () => userService.addTeamLink(adminReq, tech.id, { teamId: 'team-a', kind: 'member' }),
    { code: 'DUPLICATE_ACTIVE_TEAM_LINK' },
  );

  // 6. Elegibilidade estrita: apenas vinculados à equipe aparecem (ADMIN_MASTER e SECRETARY sem vínculo não entram)
  const eligibleBeforeA = await taskService.eligibleAssignees(adminActor, 'team-a');
  const eligibleBeforeB = await taskService.eligibleAssignees(adminActor, 'team-b');
  assert.deepEqual(eligibleBeforeA.map((u) => u.id), [tech.id]);
  assert.deepEqual(eligibleBeforeB.map((u) => u.id), []);

  // 7. Simula tarefas em diferentes situações e verifica impacto antes da transferência
  state.taskAssignments.push(
    { id: 'a1', userId: tech.id, endedAt: null, endReason: null, cycleStatus: 'AWAITING_ACCEPTANCE' },
    { id: 'a2', userId: tech.id, endedAt: null, endReason: null, cycleStatus: 'IN_PROGRESS' },
    { id: 'a3', userId: tech.id, endedAt: new Date(), endReason: 'COMPLETED', cycleStatus: 'COMPLETED' },
  );
  state.taskDiligences.push({ id: 'd1', status: 'SENT', assigneeId: tech.id });
  state.sessions.push({ id: 'sess-1', userId: tech.id, revokedAt: null });

  const impact = await userService.getTeamTransferImpact(adminActor, tech.id, { targetTeamId: 'team-b' });
  assert.equal(impact.counts.awaitingAcceptance, 1);
  assert.equal(impact.counts.inProgress, 1);
  assert.equal(impact.counts.completed, 1);
  assert.equal(impact.counts.openDiligences, 1);

  // 8. Transfere técnico da Equipe A para Equipe B (inclusive sem reason explícito, usando motivo técnico automático)
  const transfer = await userService.transferTeam(adminReq, tech.id, {
    targetTeamId: 'team-b',
  });
  assert.equal(transfer.user.teamLinks.active.length, 1);
  assert.equal(transfer.user.teamLinks.active[0].teamId, 'team-b');
  assert.equal(transfer.user.teamLinks.history.length, 1);
  assert.equal(transfer.user.teamLinks.history[0].teamId, 'team-a');
  assert.ok(transfer.user.teamLinks.history[0].endedAt instanceof Date);
  assert.equal(state.sessions[0].revokedAt instanceof Date, true);
  const changedAudit = state.auditEvents.find((e) => e.action === 'USER_TEAM_CHANGED' && e.entityId === tech.id);
  assert.ok(changedAudit);
  assert.equal(changedAudit.afterJson.reasonSource, 'SYSTEM_TECHNICAL');
  assert.ok(String(changedAudit.reason).startsWith('[Sistema]'));

  // 9. Após transferência: sai da elegibilidade da Equipe A, entra na Equipe B, e mantém suas atribuições
  const eligibleAfterA = await taskService.eligibleAssignees(adminActor, 'team-a');
  const eligibleAfterB = await taskService.eligibleAssignees(adminActor, 'team-b');
  assert.deepEqual(eligibleAfterA.map((u) => u.id), []);
  assert.deepEqual(eligibleAfterB.map((u) => u.id), [tech.id]);
  assert.equal(state.taskAssignments.filter((a) => a.userId === tech.id).length, 3);

  // 10. Múltiplos vínculos ativos e retorno à equipe anterior criando novo período
  await userService.addTeamLink(adminReq, tech.id, { teamId: 'team-a', kind: 'member', reason: 'Retorno temporário para apoio' });
  const multiUser = await userService.get(adminActor, tech.id);
  assert.equal(multiUser.teamLinks.active.length, 2);
  assert.equal(multiUser.teamLinks.history.length, 1);
  await assert.rejects(
    () => userService.transferTeam(adminReq, tech.id, { targetTeamId: 'team-a', reason: 'Sem sourceLinkId' }),
    { code: 'MULTIPLE_ACTIVE_LINKS' },
  );
});

test('transferência de gestor alerta quando equipe fica sem gestor e scopeWhere preserva acesso às próprias tarefas', async () => {
  const { prisma, state } = createInMemoryPrisma();
  const userService = createUserService({ prisma });
  const adminReq = makeReq({ userId: 'admin-1', roleCode: 'ADMIN_MASTER' });

  const mgr = await userService.create(adminReq, {
    name: 'Gestor Teste',
    email: 'mgr@seaf.gov.br',
    password: 'Password1234!',
    roleCode: 'MANAGER',
    teamId: 'team-a',
    teamLinkKind: 'manager',
  });
  state.taskRequests.push({ id: 'req-1', status: 'PENDING', teamId: 'team-a', assigneeId: mgr.id });

  const mgrImpact = await userService.getTeamTransferImpact({ userId: 'admin-1', roleCode: 'ADMIN_MASTER' }, mgr.id, { targetTeamId: 'team-b' });
  assert.ok(mgrImpact.alerts.some((a) => a.code === 'LAST_ACTIVE_MANAGER'));
  assert.ok(mgrImpact.alerts.some((a) => a.code === 'PENDING_TEAM_APPROVALS'));

  const managerScope = scopeWhere({ userId: mgr.id, roleCode: 'MANAGER' });
  assert.ok(Array.isArray(managerScope.OR));
  assert.equal(managerScope.OR.length, 2);
  assert.ok(managerScope.OR[0].team?.managers);
  assert.ok(managerScope.OR[1].currentCycle?.assignments);

  assert.equal(canAdminOpenDiligence({ nodeEnv: 'development', hmlTaskOperatorId: 'u1' }, 'u1'), false);
  assert.equal(canAdminOpenDiligence({ hml: true, nodeEnv: 'development', hmlTaskOperatorId: 'u1' }, 'u1'), true);
  assert.equal(canAdminOpenDiligence({ nodeEnv: 'production', hmlTaskOperatorId: 'u1' }, 'u1'), false);
});
