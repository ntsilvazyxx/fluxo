import { randomUUID } from 'node:crypto';
import { lockTaskAggregate, runCriticalTransaction } from '../../infrastructure/database/transaction.js';
import { AppError } from '../../shared/errors/app-error.js';
import { executeIdempotent } from '../../shared/http/idempotency.js';
import { ACTIVE_STATUSES, requireExpectedVersion, TERMINAL_STATUSES, transitionTo } from './task.policy.js';
import { requireSettledDiligences } from '../diligences/diligence-guard.js';
import { bindProcess, startProcessOnAcceptance } from '../process-catalog/task-process.js';
import { administrativeIndicators } from './task-administrative-indicators.js';
import { presentTask } from './task.presenter.js';
import { calculateAssignmentMetrics } from '../time-accounting/time-accounting.js';
import { createDeadlineService } from '../deadline/deadline.service.js';
import { presentComment } from '../comments/comment.service.js';
import { createChatService } from '../chat/chat.service.js';
import { createChatLockService } from '../chat/chat-lock.service.js';

const missing = () => new AppError(404, 'TASK_NOT_FOUND', 'Tarefa não encontrada.');
const conflict = (code, message) => new AppError(409, code, message);
export const scopeWhere = (actor) => {
  if (['ADMIN_MASTER','SECRETARY'].includes(actor.roleCode)) return {};
  if (actor.roleCode === 'MANAGER') {
    return {
      OR: [
        { team: { managers: { some: { userId: actor.userId, endedAt: null } } } },
        { currentCycle: { assignments: { some: { userId: actor.userId, OR: [{ endedAt: null }, { endReason: 'COMPLETED' }] } } } },
      ],
    };
  }
  return { currentCycle: { assignments: { some: { userId: actor.userId, OR: [{ endedAt: null }, { endReason: 'COMPLETED' }] } } } };
};
const includeCurrent = { team: true, createdBy: { select: { id: true, name: true } }, currentCycle: { include: { assignments: { include: { user: true }, orderBy: { assignedAt: 'desc' } } } } };
// LEGACY_CALENDAR depends on the calendar version snapshotted on the assignment.
// Historical rows may predate that snapshot; their metrics are unavailable, but
// the task detail must remain readable. Other inconsistencies still fail loudly.
const assignmentMetrics = (assignment, deadlinePolicy, observedAt) => (
  deadlinePolicy === 'LEGACY_CALENDAR' && assignment.acceptedAt && !assignment.calendarVersion
    ? null
    : calculateAssignmentMetrics(assignment, observedAt, { deadlinePolicy })
);
const audit = (tx, request, data) => tx.auditEvent.create({ data: { id: randomUUID(), actorId: request.auth.userId, correlationId: request.correlationId, ...data } });
const outbox = (tx, taskId, cycle, type, payload = {}) => tx.outboxEvent.create({ data: { id: randomUUID(), eventType: type, payloadJson: { taskId, cycleId: cycle.id, ...payload }, dedupeKey: `task:${taskId}:${type}:${cycle.version + 1}` } });
const requireAdminReason = (request, reason) => { if (request.auth.roleCode === 'ADMIN_MASTER' && !reason) throw new AppError(422, 'ADMIN_REASON_REQUIRED', 'A intervenção do ADMIN MASTER exige justificativa.'); };

async function canManageTeam(client, actor, teamId) {
  if (['ADMIN_MASTER','SECRETARY'].includes(actor.roleCode)) return true;
  if (actor.roleCode !== 'MANAGER') return false;
  return Boolean(await client.teamManager.findFirst({ where: { teamId, userId: actor.userId, endedAt: null } }));
}
export async function requireManagement(client, request, teamId, reason) {
  requireAdminReason(request, reason);
  if (!(await canManageTeam(client, request.auth, teamId))) throw missing();
}
export async function lockTaskPointer(client, taskId) {
  const initial = await client.task.findFirst({
    where: { id: taskId, deletedAt: null },
    select: { id: true, teamId: true, parentCycleId: true, currentCycleId: true, createdById: true },
  });
  if (!initial?.currentCycleId) throw missing();
  let parentCycle = null;
  if (initial.parentCycleId) {
    parentCycle = await client.taskCycle.findUnique({
      where: { id: initial.parentCycleId },
      select: { id: true, taskId: true, closedAt: true },
    });
    if (!parentCycle) throw missing();
    await lockTaskAggregate(client, {
      rootTaskId: parentCycle.taskId,
      subtaskIds: [initial.id],
      cycleIds: [parentCycle.id, initial.currentCycleId],
    });
  } else {
    await lockTaskAggregate(client, { rootTaskId: initial.id, cycleIds: [initial.currentCycleId] });
  }
  const task = await client.task.findFirst({
    where: { id: taskId, deletedAt: null },
    select: { id: true, teamId: true, parentCycleId: true, currentCycleId: true, createdById: true },
  });
  if (!task?.currentCycleId) throw missing();
  if (parentCycle) parentCycle = await client.taskCycle.findUnique({ where: { id: parentCycle.id } });
  return { task, parentCycle, rootTaskId: parentCycle?.taskId ?? task.id, subtaskIds: parentCycle ? [task.id] : [] };
}
async function lockCurrent(client, taskId) {
  const { task, parentCycle } = await lockTaskPointer(client, taskId);
  if (parentCycle?.closedAt) throw conflict('PARENT_CYCLE_CLOSED', 'O ciclo principal da subtarefa já foi encerrado.');
  const cycle = await client.taskCycle.findUnique({ where: { id: task.currentCycleId }, include: { assignments: { where: { endedAt: null } }, requests: { where: { status: 'PENDING' } } } });
  if (!cycle || cycle.closedAt) throw conflict('TASK_CYCLE_CLOSED', 'O ciclo atual já foi encerrado.');
  const assignment = cycle.assignments[0] ?? null;
  if (assignment) await lockTaskAggregate(client, { assignmentIds: [assignment.id], requestIds: cycle.requests.map((item)=>item.id) });
  return { task, cycle, assignment };
}
async function lockTerminal(client, taskId) {
  const { task, parentCycle } = await lockTaskPointer(client, taskId);
  const cycle = await client.taskCycle.findUnique({ where: { id: task.currentCycleId } });
  if (!cycle?.closedAt) throw conflict('TASK_CYCLE_ACTIVE', 'A tarefa ainda possui um ciclo ativo.');
  if (parentCycle) {
    if (parentCycle.closedAt) {
      throw conflict('PARENT_CYCLE_CLOSED', 'Não é possível reabrir uma subtarefa de ciclo principal encerrado.');
    }
  }
  return { task, cycle };
}
async function lockForCancellation(client, taskId) {
  const initial = await client.task.findFirst({
    where: { id: taskId, deletedAt: null },
    select: { id: true, parentCycleId: true, currentCycleId: true, createdById: true },
  });
  if (!initial?.currentCycleId) throw missing();
  let task;
  let rootTaskId;
  let subtaskIds;
  if (initial.parentCycleId) {
    ({ task, rootTaskId, subtaskIds } = await lockTaskPointer(client, taskId));
  } else {
    await lockTaskAggregate(client, { rootTaskId: initial.id });
    task = await client.task.findFirst({
      where: { id: taskId, deletedAt: null },
      select: { id: true, teamId: true, parentCycleId: true, currentCycleId: true, createdById: true },
    });
    if (!task?.currentCycleId) throw missing();
    rootTaskId = task.id;
    subtaskIds = [];
  }
  const childPointers = await client.task.findMany({ where: { parentCycleId: task.currentCycleId, currentCycle: { status: { in: ACTIVE_STATUSES } } }, select: { id: true, currentCycleId: true }, orderBy: { id: 'asc' } });
  const cycleIds = [task.currentCycleId, ...childPointers.map((child) => child.currentCycleId)];
  await lockTaskAggregate(client, { rootTaskId, subtaskIds: [...subtaskIds, ...childPointers.map((child) => child.id)], cycleIds });
  const cycles = await client.taskCycle.findMany({ where: { id: { in: cycleIds } }, include: { assignments: { where: { endedAt: null } }, requests: { where: { status: 'PENDING' } } } });
  const assignments = cycles.flatMap((cycle) => cycle.assignments);
  const requests = cycles.flatMap((cycle) => cycle.requests);
  await lockTaskAggregate(client, { assignmentIds: assignments.map((item) => item.id), requestIds: requests.map((item) => item.id) });
  const byId = new Map(cycles.map((cycle) => [cycle.id, cycle]));
  const cycle = byId.get(task.currentCycleId);
  if (!cycle || cycle.closedAt) throw conflict('TASK_CYCLE_CLOSED', 'O ciclo atual já foi encerrado.');
  return { root: { task, cycle, assignment: cycle.assignments[0] ?? null }, children: childPointers.map((child) => ({ ...child, currentCycle: byId.get(child.currentCycleId) })).filter((child) => child.currentCycle && !child.currentCycle.closedAt && ACTIVE_STATUSES.includes(child.currentCycle.status)) };
}
async function closePendingRequests(tx, cycleId, status, actorId, now) {
  const pending = await tx.taskRequest.findMany({ where: { cycleId, status: 'PENDING' }, select: { id: true, assignmentId: true } });
  if (!pending.length) return;
  await tx.taskPauseInterval.updateMany({ where: { requestId: { in: pending.map((item)=>item.id) }, endedAt: null }, data: { endedAt: now } });
  await tx.taskRequest.updateMany({ where: { id: { in: pending.map((item)=>item.id) } }, data: { status, decidedAt: now, decidedById: actorId } });
}
async function restartCycle(prisma, request, id, input, key, action, chatLockService) {
  return executeIdempotent(prisma, {
    actorId: request.auth.userId,
    key,
    payload: { id, action, ...input },
    operation: async (tx) => {
      const { task, cycle } = await lockTerminal(tx, id);
      await requireManagement(tx, request, task.teamId, input.reason);
      requireExpectedVersion(cycle, input.expectedVersion);
      transitionTo(cycle.status, action);
      const now = new Date();
      const newCycle = await tx.taskCycle.create({
        data: {
          id: randomUUID(),
          taskId: task.id,
          cycleNumber: cycle.cycleNumber + 1,
          title: cycle.title,
          description: cycle.description,
          priority: cycle.priority,
          status: 'PENDING',
          deadlineAt: null,
          openedAt: now,
        },
      });
      await tx.task.update({
        where: { id: task.id },
        data: { currentCycleId: newCycle.id, version: { increment: 1 } },
      });
      if (chatLockService) {
        await chatLockService.releaseCycleClosedLock(tx, task.id, newCycle.id, request.auth.userId);
      }
      const eventType = action === 'reopen' ? 'TASK_REOPENED' : 'TASK_RESTORED';
      await audit(tx, request, {
        entityType: 'Task',
        entityId: task.id,
        action: eventType,
        beforeJson: { previousCycleId: cycle.id, previousCycleNumber: cycle.cycleNumber, previousStatus: cycle.status },
        afterJson: { cycleId: newCycle.id, cycleNumber: newCycle.cycleNumber, status: 'PENDING', deadlineAt: null },
        reason: input.reason,
      });
      await tx.outboxEvent.create({
        data: {
          id: randomUUID(),
          eventType,
          payloadJson: { taskId: task.id, previousCycleId: cycle.id, cycleId: newCycle.id },
          dedupeKey: `task:${task.id}:${eventType}:${newCycle.id}`,
        },
      });
      return presentTask(await tx.task.findUnique({ where: { id: task.id }, include: includeCurrent }));
    },
  });
}

const activeDeadlineFilter = (deadline) => [
  { deadlinePolicy: 'LEGACY_CALENDAR', deadlineAt: deadline },
  { deadlinePolicy: 'RUNNING_CLOCK', status: 'AWAITING_ACCEPTANCE', acceptanceDeadlineAt: deadline },
  { deadlinePolicy: 'RUNNING_CLOCK', status: 'IN_PROGRESS', executionDeadlineAt: deadline },
];

async function taskLinksAvailable(client) {
  if (!client.taskLink) return false;
  const rows = await client.$queryRaw`
    SELECT 1 FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'task_links'
  `;
  return rows.length === 1;
}

const presentLink = (link) => ({ ...link, createdAt: link.createdAt.toISOString(), updatedAt: link.updatedAt.toISOString() });

async function addTaskLink(tx, request, taskId, url) {
  const link = await tx.taskLink.create({ data: { id: randomUUID(), taskId, url } });
  await audit(tx, request, { entityType: 'TaskLink', entityId: link.id, action: 'TASK_LINK_CREATED', afterJson: { taskId, url } });
  return presentLink(link);
}

const activeWorkload = {
  endedAt: null,
  cycle: {
    closedAt: null,
    status: { in: ['AWAITING_ACCEPTANCE', 'IN_PROGRESS'] },
    currentForTask: { is: { deletedAt: null } },
  },
};
const overloadThreshold = 6;

async function reportOverload(tx, taskId, cycle, teamId, assigneeId, assignmentId) {
  if (await tx.taskAssignment.count({ where: { ...activeWorkload, userId: assigneeId } }) >= overloadThreshold) {
    const eventType = 'TASK_ASSIGNEE_OVERLOADED';
    await tx.outboxEvent.create({
      data: {
        id: randomUUID(), eventType, payloadJson: { taskId, cycleId: cycle.id, teamId, assignmentId },
        dedupeKey: `task:${taskId}:${eventType}:${assignmentId}`,
      },
    });
  }
}

export const createTaskService = ({ prisma, attachmentService, chatService = createChatService({ prisma }), chatLockService = createChatLockService({ prisma }) }) => ({
  async list(actor, filters, mode = 'all') {
    const now = new Date();
    const historyParticipation = mode === 'history' ? (filters.participation ?? 'current') : 'current';
    const baseScope = mode === 'history' && historyParticipation !== 'current'
      ? {
          OR: [
            scopeWhere(actor),
            { cycles: { some: { assignments: { some: { userId: actor.userId } } } } },
          ],
        }
      : scopeWhere(actor);
    const where = { deletedAt: null, AND: [baseScope] };
    const responsibility = (userId) => ({ assignments: { some: { userId, OR: [{ endedAt: null }, { endReason: 'COMPLETED' }] } } });
    // Compose constraints: filters must never replace scope, mode or one another.
    if (mode === 'kanban') where.AND.push({ currentCycle: { status: { in: ACTIVE_STATUSES } } });
    if (mode === 'history') {
      if (historyParticipation === 'historical') {
        where.AND.push({
          cycles: { some: { assignments: { some: { userId: actor.userId, endedAt: { not: null }, endReason: { not: 'COMPLETED' } } } } },
        });
      } else if (historyParticipation === 'current') {
        where.AND.push({ currentCycle: { status: { in: TERMINAL_STATUSES } } });
      }
    }
    if (mode === 'mine') where.AND.push({ currentCycle: responsibility(actor.userId) });
    if (filters.teamId) where.teamId = filters.teamId;
    const cycleFilter = {};
    if (filters.priority) cycleFilter.priority = filters.priority;
    if (filters.status) cycleFilter.status = filters.status;
    if (filters.responsibleId) {
      if ((mode === 'mine' || actor.roleCode === 'TECHNICIAN') && filters.responsibleId !== actor.userId) where.id = '__outside_scope__';
      else where.AND.push({ currentCycle: responsibility(filters.responsibleId) });
    }
    if (filters.deadlineFrom || filters.deadlineTo) {
      const range = { ...(filters.deadlineFrom && { gte: filters.deadlineFrom }), ...(filters.deadlineTo && { lte: filters.deadlineTo }) };
      where.AND.push({ currentCycle: { OR: activeDeadlineFilter(range) } });
    }
    if (filters.overdue === 'true') {
      where.AND.push({ currentCycle: { status: { in: ACTIVE_STATUSES }, OR: activeDeadlineFilter({ lt: now }) } });
    }
    if (filters.overdue === 'false') {
      cycleFilter.OR = [
        ...activeDeadlineFilter(null), ...activeDeadlineFilter({ gte: now }),
        { deadlinePolicy: 'RUNNING_CLOCK', status: 'PENDING' },
        { status: { in: TERMINAL_STATUSES } },
      ];
    }
    if (filters.search) {
      const numeric = /^\d+$/.test(filters.search) ? BigInt(filters.search) : null;
      where.OR = [{ currentCycle: { title: { contains: filters.search } } }, ...(numeric ? [{ publicNumber: numeric }] : [])];
    }
    if (Object.keys(cycleFilter).length) where.currentCycle = cycleFilter;
    const skip = (filters.page - 1) * filters.pageSize;
    const [total, tasks] = await Promise.all([prisma.task.count({ where }), prisma.task.findMany({ where, include: includeCurrent, orderBy: { updatedAt: 'desc' }, skip, take: filters.pageSize })]);
    const attachmentCounts = new Map();
    if (tasks.length && prisma.taskAttachment) {
      const attachments = await prisma.taskAttachment.findMany({
        where: { deletedAt: null, cycle: { taskId: { in: tasks.filter((task) =>
          ['ADMIN_MASTER', 'SECRETARY', 'MANAGER'].includes(actor.roleCode) ||
          task.currentCycle?.assignments.some(({ userId, endedAt }) => userId === actor.userId && !endedAt),
        ).map(({ id }) => id) } } },
        select: { cycle: { select: { taskId: true } } },
      });
      for (const { cycle } of attachments) {
        attachmentCounts.set(cycle.taskId, (attachmentCounts.get(cycle.taskId) ?? 0) + 1);
      }
    }
    const linkCounts = new Map();
    if (tasks.length && await taskLinksAvailable(prisma)) {
      const grouped = await prisma.taskLink.groupBy({
        by: ['taskId'], where: { taskId: { in: tasks.map(({ id }) => id) } }, _count: { _all: true },
      });
      for (const row of grouped) linkCounts.set(row.taskId, row._count._all);
    }
    const indicators = await administrativeIndicators(prisma, tasks);
    let activeTeamIds = null;
    if (tasks.length && prisma.teamMember && prisma.teamManager) {
      const [mLinks, gLinks] = await Promise.all([
        prisma.teamMember.findMany({ where: { userId: actor.userId, leftAt: null }, select: { teamId: true } }),
        prisma.teamManager.findMany({ where: { userId: actor.userId, endedAt: null }, select: { teamId: true } }),
      ]);
      activeTeamIds = new Set([...mLinks.map((x) => x.teamId), ...gLinks.map((x) => x.teamId)]);
    }
    return {
      tasks: tasks.map((task) => {
        const currentAssignments = task.currentCycle?.assignments ?? [];
        const completedByMe = task.currentCycle?.status === 'COMPLETED' && currentAssignments.some(
          (a) => a.userId === actor.userId && (a.endedAt === null || a.endReason === 'COMPLETED'),
        );
        const currentAssignee = currentAssignments.some((a) => a.userId === actor.userId && a.endedAt === null);
        const participationKind = completedByMe ? 'COMPLETED_BY_ME' : (currentAssignee ? 'CURRENT_ASSIGNEE' : 'HISTORICAL');
        return {
          ...presentTask(task),
          ...indicators.get(task.currentCycleId),
          attachmentCount: attachmentCounts.get(task.id) ?? 0,
          linkCount: linkCounts.get(task.id) ?? 0,
          fromDifferentTeam: Boolean(activeTeamIds && activeTeamIds.size > 0 && task.teamId && !activeTeamIds.has(task.teamId)),
          ...(mode === 'history' ? { participationKind } : {}),
        };
      }),
      meta: { page: filters.page, pageSize: filters.pageSize, total, totalPages: Math.ceil(total / filters.pageSize) },
    };
  },

  async linkAvailability() {
    return taskLinksAvailable(prisma);
  },

  async listLinks(actor, taskId) {
    const task = await prisma.task.findFirst({
      where: { id: taskId, deletedAt: null, ...scopeWhere(actor) },
      select: { id: true, createdById: true, currentCycle: { select: { closedAt: true, status: true } },
        parentCycle: { select: { closedAt: true } } },
    });
    if (!task) throw missing();
    const available = await taskLinksAvailable(prisma);
    if (!available) return { available, canManage: false, links: [] };
    const canManage = task.createdById === actor.userId &&
      Boolean(task.currentCycle && !task.currentCycle.closedAt && !TERMINAL_STATUSES.includes(task.currentCycle.status) && !task.parentCycle?.closedAt) &&
      ['SECRETARY', 'MANAGER', 'ADMIN_MASTER'].includes(actor.roleCode);
    return { available, canManage, links: await prisma.taskLink.findMany({ where: { taskId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }) };
  },

  async writeLink(request, taskId, linkId, input, method, key) {
    return executeIdempotent(prisma, {
      actorId: request.auth.userId, key, payload: { taskId, linkId, input, method },
      status: method === 'POST' ? 201 : 200,
      operation: async (tx) => {
        const { task, cycle } = await lockCurrent(tx, taskId);
        if (!(await canManageTeam(tx, request.auth, task.teamId))) throw missing();
        if (task.createdById !== request.auth.userId) throw new AppError(403, 'FORBIDDEN', 'Somente o criador original pode editar links.');
        if (TERMINAL_STATUSES.includes(cycle.status)) throw conflict('TASK_CYCLE_CLOSED', 'O ciclo atual já foi encerrado.');
        if (!await taskLinksAvailable(tx)) throw new AppError(503, 'TASK_LINKS_UNAVAILABLE', 'Os links aguardam a atualização do banco.');
        if (method === 'POST') {
          if (await tx.taskLink.count({ where: { taskId } }) >= 50) throw conflict('TASK_LINK_LIMIT', 'A tarefa já tem 50 links.');
          return addTaskLink(tx, request, taskId, input.url);
        }
        const current = await tx.taskLink.findFirst({ where: { id: linkId, taskId } });
        if (!current) throw new AppError(404, 'TASK_LINK_NOT_FOUND', 'Link não encontrado.');
        const removed = method === 'DELETE';
        const link = removed
          ? await tx.taskLink.delete({ where: { id: current.id } })
          : await tx.taskLink.update({ where: { id: current.id }, data: { url: input.url } });
        await audit(tx, request, {
          entityType: 'TaskLink', entityId: current.id, action: removed ? 'TASK_LINK_DELETED' : 'TASK_LINK_UPDATED',
          beforeJson: { taskId, url: current.url }, afterJson: removed ? undefined : { taskId, url: link.url }, reason: input.reason,
        });
        return presentLink(link);
      },
    });
  },

  async eligibleAssignees(actor, teamId) {
    if (!(await canManageTeam(prisma, actor, teamId))) throw missing();
    const team = await prisma.team.findFirst({ where: { id: teamId, isActive: true }, select: { id: true } });
    if (!team) return [];
    const users = await prisma.user.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        OR: [
          { memberships: { some: { teamId, leftAt: null } } },
          { managedTeams: { some: { teamId, endedAt: null } } },
        ],
      },
      select: { id: true, name: true, isActive: true, role: { select: { code: true, label: true } } },
      orderBy: { name: 'asc' },
    });
    if (!users.length) return users;
    const counts = await prisma.taskAssignment.groupBy({
      by: ['userId'],
      where: { ...activeWorkload, userId: { in: users.map(({ id }) => id) } },
      _count: { _all: true },
    });
    const byUser = new Map(counts.map(({ userId, _count }) => [userId, _count._all]));
    return users.map((user) => {
      const activeCount = byUser.get(user.id) ?? 0;
      return { ...user, activeCount, overloaded: activeCount >= overloadThreshold };
    });
  },

  async calendar(actor, filters) {
    const now = new Date();
    let startDate;
    let endDate;
    if (filters.month) {
      const [year, month] = filters.month.split('-').map(Number);
      startDate = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
      endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
    } else {
      startDate = filters.start ?? new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1, 0, 0, 0));
      endDate = filters.end ?? new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999));
    }

    const where = {
      deletedAt: null,
      currentCycleId: { not: null },
      AND: [scopeWhere(actor)],
    };

    if (filters.teamId) where.teamId = filters.teamId;

    const responsibility = (userId) => ({
      assignments: { some: { userId, OR: [{ endedAt: null }, { endReason: 'COMPLETED' }] } },
    });

    if (filters.responsibleId) {
      if (actor.roleCode === 'TECHNICIAN' && filters.responsibleId !== actor.userId) {
        where.id = '__outside_scope__';
      } else {
        where.AND.push({ currentCycle: responsibility(filters.responsibleId) });
      }
    }

    where.currentCycle = {
      ...(where.currentCycle ?? {}),
      OR: [
        { deadlineAt: { gte: startDate, lte: endDate } },
        { openedAt: { gte: startDate, lte: endDate } },
        { status: { in: ACTIVE_STATUSES } },
      ],
    };

    const [tasks, exceptions] = await Promise.all([
      prisma.task.findMany({
        where,
        include: includeCurrent,
        orderBy: { currentCycle: { deadlineAt: 'asc' } },
        take: 300,
      }),
      prisma.calendarException.findMany({
        where: {
          localDate: { gte: startDate, lte: endDate },
        },
        select: {
          id: true,
          localDate: true,
          type: true,
          description: true,
        },
        orderBy: { localDate: 'asc' },
      }),
    ]);

    return {
      period: { start: startDate, end: endDate },
      tasks: tasks.map(presentTask),
      exceptions: exceptions.map((e) => ({
        id: e.id,
        date: e.localDate.toISOString().slice(0, 10),
        type: e.type,
        description: e.description,
      })),
    };
  },

  async detail(actor, id) {
    const assignmentInclude = { user: true, pauseIntervals: { orderBy: { startedAt: 'asc' } }, calendarVersion: { include: { calendar: true, schedules: true, exceptions: true } } };
    const task = await prisma.task.findFirst({ where: { id, deletedAt: null, ...scopeWhere(actor) }, include: { team: true, createdBy: { select: { id: true, name: true } }, currentCycle: { include: { assignments: { include: assignmentInclude, orderBy: { assignedAt: 'desc' } } } }, cycles: { include: { assignments: { include: assignmentInclude, orderBy: { assignedAt: 'asc' } }, requests: { include: { pauseIntervals: true }, orderBy: { createdAt: 'asc' } }, deadlineChanges: { orderBy: { createdAt: 'asc' } }, notes: { orderBy: { createdAt: 'asc' } } }, orderBy: { cycleNumber: 'asc' } } } });
    if (!task) throw missing();
    const [parentCycle, subtasks, comments] = await Promise.all([
      task.parentCycleId
        ? prisma.taskCycle.findUnique({
            where: { id: task.parentCycleId },
            include: { task: { select: { id: true, publicNumber: true } } },
          })
        : null,
      prisma.task.findMany({
        where: { parentCycleId: { in: task.cycles.map((cycle) => cycle.id) }, deletedAt: null },
        include: includeCurrent,
        orderBy: { createdAt: 'asc' },
      }),
      prisma.taskComment
        ? prisma.taskComment.findMany({
            where: { taskId: task.id },
            include: { author: { select: { id: true, name: true, role: { select: { code: true, label: true } } } } },
            orderBy: { createdAt: 'asc' },
          })
        : Promise.resolve([]),
    ]);
    const ids = [task.id, ...task.cycles.map((cycle)=>cycle.id), ...task.cycles.flatMap((cycle)=>cycle.assignments.map((item)=>item.id))];
    const events = await prisma.auditEvent.findMany({ where: { entityId: { in: ids } }, orderBy: { createdAt: 'asc' } });
    const observedAt = new Date();
    return { ...presentTask(task), parentTask: parentCycle ? { id: parentCycle.task.id, publicNumber: String(parentCycle.task.publicNumber), cycleId: parentCycle.id, title: parentCycle.title } : null, subtasks: subtasks.map(presentTask), cycles: task.cycles.map((cycle)=>({ id: cycle.id, cycleNumber: cycle.cycleNumber, title: cycle.title, description: cycle.description, priority: cycle.priority, status: cycle.status, deadlineAt: cycle.deadlineAt, version: cycle.version, openedAt: cycle.openedAt, closedAt: cycle.closedAt, completionText: cycle.completionText, assignments: cycle.assignments.map((a)=>({ id:a.id,userId:a.userId,user:{id:a.user.id,name:a.user.name},assignedAt:a.assignedAt,acceptedAt:a.acceptedAt,endedAt:a.endedAt,endReason:a.endReason,calendarVersionId:a.calendarVersionId,pauses:a.pauseIntervals,metrics:assignmentMetrics(a, cycle.deadlinePolicy, observedAt) })), requests:cycle.requests.map(r=>({id:r.id,type:r.type,status:r.status,reason:r.reason,proposedDeadlineAt:r.proposedDeadlineAt,decidedById:r.decidedById,decidedAt:r.decidedAt,decisionReason:r.decisionReason,createdAt:r.createdAt,pauses:r.pauseIntervals})), deadlineChanges: cycle.deadlineChanges, notes: cycle.notes })), history: events, comments: comments.map(presentComment) };
  },

  async create(request, input, key) {
    requireAdminReason(request, input.reason);
    const deadlineService = createDeadlineService({ prisma });
    const acceptanceDeadlineAt = deadlineService.calculateAcceptanceDeadline(new Date(), input.acceptanceDurationMinutes);
    const result = await executeIdempotent(prisma, { actorId: request.auth.userId, key, payload: input, status: 201, operation: async (tx) => {
      const team = await tx.team.findFirst({ where: { id: input.teamId } });
      if (!team) throw new AppError(404, 'TEAM_NOT_FOUND', 'Equipe não encontrada.');
      if (!team.isActive) throw new AppError(409, 'TEAM_INACTIVE', 'A equipe está inativa e não aceita novos encaminhamentos.');
      if (!(await canManageTeam(tx, request.auth, team.id))) throw new AppError(404, 'TEAM_NOT_FOUND', 'Equipe não encontrada.');
      const responsible=await tx.user.findFirst({where:{id:input.userId,isActive:true,deletedAt:null},include:{role:true,memberships:{where:{teamId:team.id,leftAt:null}},managedTeams:{where:{teamId:team.id,endedAt:null}}}});
      if(!responsible||(!responsible.memberships.length&&!responsible.managedTeams.length))throw new AppError(422,'ASSIGNEE_NOT_ELIGIBLE','Responsável não elegível para a equipe.');
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${responsible.id} FOR UPDATE`;
      const taskId=randomUUID(), cycleId=randomUUID(), assignmentId=randomUUID(), now=new Date();
      await tx.task.create({
        data: {
          id: taskId,
          teamId: team.id,
          createdById: request.auth.userId,
          sigadocProcessNumber: input.sigadocProcessNumber ? input.sigadocProcessNumber.trim() : null,
          sigadocProcessLink: input.sigadocProcessLink ? input.sigadocProcessLink.trim() : null,
        },
      });
      const processBinding = input.process ? await bindProcess(tx, { taskId, teamId: team.id, process: input.process, now }) : null;
      const cycle = await tx.taskCycle.create({ data: { id: cycleId, taskId, cycleNumber: 1, title: input.title, description: input.description, priority: input.priority, status:'AWAITING_ACCEPTANCE', deadlinePolicy:'RUNNING_CLOCK', acceptanceDurationMinutes:input.acceptanceDurationMinutes, executionDurationMinutes:input.executionDurationMinutes, acceptanceDeadlineAt, openedAt: now } });
      await tx.task.update({ where: { id: taskId }, data: { currentCycleId: cycleId } });
      await tx.taskAssignment.create({data:{id:assignmentId,cycleId,userId:responsible.id,assignedById:request.auth.userId,assignedAt:now,acceptanceDeadlineAt}});
      await chatService.ensureConversationForTask(tx, taskId, cycleId, request.auth.userId, responsible.id);
      await audit(tx, request, { entityType:'Task',entityId:taskId,action:'TASK_CREATED_AND_ASSIGNED',afterJson:{teamId:team.id,cycleId,assignmentId,userId:responsible.id,...(processBinding && { processBinding }),deadlinePolicy:'RUNNING_CLOCK',acceptanceDeadlineAt,acceptanceDurationMinutes:input.acceptanceDurationMinutes,executionDurationMinutes:input.executionDurationMinutes,adminTaskCreationException:request.auth.roleCode==='ADMIN_MASTER',sigadocProcessNumber: input.sigadocProcessNumber ? input.sigadocProcessNumber.trim() : null, sigadocProcessLink: input.sigadocProcessLink ? input.sigadocProcessLink.trim() : null},reason:input.reason });
      await outbox(tx, taskId, cycle, 'TASK_ASSIGNED',{userId:responsible.id,assignmentId});
      await reportOverload(tx, taskId, cycle, team.id, responsible.id, assignmentId);
      await attachmentService.claimInitial(tx, request.auth.userId, cycleId, input.initialAttachmentIds, taskId);
      if (input.links?.length) {
        if (!await taskLinksAvailable(tx)) throw new AppError(503, 'TASK_LINKS_UNAVAILABLE', 'Os links aguardam a atualização do banco.');
        for (const url of input.links) await addTaskLink(tx, request, taskId, url);
      }
      return presentTask(await tx.task.findUnique({ where:{id:taskId},include:includeCurrent }));
    } });
    if (result.replayed && input.initialAttachmentIds?.length) {
      await attachmentService.verifyInitialReplay(request.auth.userId, result.body.id, input.initialAttachmentIds);
    }
    return result;
  },

  async update(request, id, input) {
    return runCriticalTransaction(prisma, async (tx) => {
      const { task, cycle } = await lockCurrent(tx, id);
      await requireManagement(tx, request, task.teamId, input.reason);
      if (task.createdById !== request.auth.userId) {
        throw new AppError(403, 'FORBIDDEN', 'Somente o criador original pode editar a tarefa.');
      }
      requireExpectedVersion(cycle, input.expectedVersion);
      const beforeTask = await tx.task.findUnique({ where: { id: task.id }, select: { sigadocProcessNumber: true, sigadocProcessLink: true } });
      const sigadocNumberUpdated = input.sigadocProcessNumber !== undefined;
      const sigadocLinkUpdated = input.sigadocProcessLink !== undefined;
      const sigadocUpdated = sigadocNumberUpdated || sigadocLinkUpdated;

      if (sigadocUpdated) {
        await tx.task.update({
          where: { id: task.id },
          data: {
            ...(sigadocNumberUpdated ? { sigadocProcessNumber: input.sigadocProcessNumber ? input.sigadocProcessNumber.trim() : null } : {}),
            ...(sigadocLinkUpdated ? { sigadocProcessLink: input.sigadocProcessLink ? input.sigadocProcessLink.trim() : null } : {}),
          },
        });
      }

      const before={title:cycle.title,description:cycle.description,priority:cycle.priority,version:cycle.version,sigadocProcessNumber:beforeTask?.sigadocProcessNumber??null,sigadocProcessLink:beforeTask?.sigadocProcessLink??null};
      const result=await tx.taskCycle.updateMany({where:{id:cycle.id,version:input.expectedVersion,closedAt:null},data:{...(input.title?{title:input.title}:{}),...(input.description?{description:input.description}:{}),...(input.priority?{priority:input.priority}:{}),version:{increment:1}}});
      if(result.count!==1)throw conflict('TASK_VERSION_CONFLICT','A tarefa foi alterada por outra pessoa.');
      const updated=await tx.taskCycle.findUnique({where:{id:cycle.id}});
      const newSigadocNumber = sigadocNumberUpdated ? (input.sigadocProcessNumber ? input.sigadocProcessNumber.trim() : null) : (beforeTask?.sigadocProcessNumber ?? null);
      const newSigadocLink = sigadocLinkUpdated ? (input.sigadocProcessLink ? input.sigadocProcessLink.trim() : null) : (beforeTask?.sigadocProcessLink ?? null);
      await audit(tx,request,{entityType:'TaskCycle',entityId:cycle.id,action:'TASK_EDITED',beforeJson:before,afterJson:{title:updated.title,description:updated.description,priority:updated.priority,version:updated.version,sigadocProcessNumber:newSigadocNumber,sigadocProcessLink:newSigadocLink},reason:input.reason});
      await outbox(tx, id, cycle, 'TASK_EDITED');
      return presentTask(await tx.task.findUnique({where:{id},include:includeCurrent}));
    });
  },

  async assign(request, id, input, key) {
    const deadlineService = createDeadlineService({ prisma });
    return executeIdempotent(prisma,{actorId:request.auth.userId,key,payload:{id,...input},operation:async(tx)=>{
      const {task,cycle,assignment}=await lockCurrent(tx,id); await requireManagement(tx,request,task.teamId,input.reason); requireExpectedVersion(cycle,input.expectedVersion); transitionTo(cycle.status,'assign');
      const team=await tx.team.findUnique({where:{id:task.teamId},select:{isActive:true}});
      if(!team?.isActive)throw new AppError(409,'TEAM_INACTIVE','A equipe está inativa e não aceita novos encaminhamentos.');
      if(assignment&&!input.reason)throw new AppError(422,'REASSIGNMENT_REASON_REQUIRED','A reatribuição exige justificativa.');
      const user=await tx.user.findFirst({where:{id:input.userId,isActive:true,deletedAt:null},include:{role:true,memberships:{where:{teamId:task.teamId,leftAt:null}},managedTeams:{where:{teamId:task.teamId,endedAt:null}}}});
      if(!user||(!user.memberships.length&&!user.managedTeams.length))throw new AppError(422,'ASSIGNEE_NOT_ELIGIBLE','O responsável não está ativo ou elegível para a equipe.');
      const now=new Date();
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`;
      const calendar = cycle.deadlinePolicy === 'LEGACY_CALENDAR'
        ? await tx.workCalendar.findFirst({ where: { teamId: task.teamId, activeVersionId: { not: null } }, select: { activeVersionId: true } })
        : null;
      let acceptanceDeadlineAt = null;
      let executionDeadlineAt = null;
      if(cycle.deadlinePolicy === 'RUNNING_CLOCK') {
        acceptanceDeadlineAt = deadlineService.calculateAcceptanceDeadline(now, input.acceptanceDurationMinutes);
      }
      if(assignment){await closePendingRequests(tx,cycle.id,'CLOSED_BY_REASSIGNMENT',request.auth.userId,now);await tx.taskAssignment.update({where:{id:assignment.id},data:{endedAt:now,endReason:'REASSIGNED'}});}
      const created=await tx.taskAssignment.create({data:{id:randomUUID(),cycleId:cycle.id,userId:user.id,assignedById:request.auth.userId,calendarVersionId:calendar?.activeVersionId??null,assignedAt:now,acceptanceDeadlineAt}});
      const cycleData = { status:'AWAITING_ACCEPTANCE', acceptanceDurationMinutes: cycle.deadlinePolicy === 'RUNNING_CLOCK' ? input.acceptanceDurationMinutes : cycle.acceptanceDurationMinutes, executionDurationMinutes: cycle.deadlinePolicy === 'RUNNING_CLOCK' ? input.executionDurationMinutes : cycle.executionDurationMinutes, acceptanceDeadlineAt, executionDeadlineAt, version: { increment: 1 } };
      await tx.taskCycle.update({where:{id:cycle.id},data:cycleData});
      if (assignment) {
        await chatService.handleTaskReassignment(tx, id, cycle.id, request.auth.userId, user.id, assignment.userId);
      } else {
        await chatService.ensureConversationForTask(tx, id, cycle.id, request.auth.userId, user.id);
      }
      await audit(tx,request,{entityType:'TaskAssignment',entityId:created.id,action:assignment?'TASK_REASSIGNED':'TASK_ASSIGNED',afterJson:{taskId:id,cycleId:cycle.id,userId:user.id,deadlinePolicy:cycle.deadlinePolicy,acceptanceDeadlineAt,acceptanceDurationMinutes:input.acceptanceDurationMinutes,executionDurationMinutes:input.executionDurationMinutes,previousAssignmentId: assignment?.id, previousEndedAt: assignment?.endedAt, previousEndReason: assignment?.endReason},reason:input.reason});await outbox(tx,id,cycle,assignment?'TASK_REASSIGNED':'TASK_ASSIGNED',{userId:user.id,assignmentId:created.id,previousAssignmentId: assignment?.id});
      await reportOverload(tx, id, cycle, task.teamId, user.id, created.id);
      return presentTask(await tx.task.findUnique({where:{id},include:includeCurrent}));
    }});
  },

  async accept(request, assignmentId, input, key) {
    const deadlineService = createDeadlineService({ prisma });
    return executeIdempotent(prisma,{actorId:request.auth.userId,key,payload:{assignmentId,...input},operation:async(tx)=>{
      const initial=await tx.taskAssignment.findUnique({where:{id:assignmentId},include:{cycle:{include:{task:true}}}});if(!initial)throw new AppError(404,'ASSIGNMENT_NOT_FOUND','Atribuição não encontrada.');
      const {task,cycle,assignment}=await lockCurrent(tx,initial.cycle.taskId);requireExpectedVersion(cycle,input.expectedVersion);transitionTo(cycle.status,'accept');
      if(!assignment||assignment.id!==assignmentId||assignment.userId!==request.auth.userId)throw conflict('ASSIGNMENT_NOT_CURRENT','A atribuição não é mais atual ou não pertence a você.');
      const now=new Date();
      const waitingMilliseconds = Math.max(0, now.getTime() - assignment.assignedAt.getTime());
      const acceptedWithinDeadline = deadlineService.validateAcceptanceWithinDeadline(now, assignment.acceptanceDeadlineAt);
      const executionDeadlineAt=cycle.deadlinePolicy==='RUNNING_CLOCK'?deadlineService.calculateExecutionDeadline(now, cycle.executionDurationMinutes):cycle.deadlineAt;
      await tx.taskAssignment.update({where:{id:assignment.id},data:{acceptedAt:now}});await tx.taskCycle.update({where:{id:cycle.id},data:{status:'IN_PROGRESS',executionDeadlineAt,version:{increment:1}}});
      await startProcessOnAcceptance(tx, task.id, now);
      await audit(tx,request,{entityType:'TaskAssignment',entityId:assignment.id,action:'ASSIGNMENT_ACCEPTED',afterJson:{acceptedAt:now,waitingMilliseconds,acceptedWithinDeadline,executionDeadlineAt,executionDurationMinutes:cycle.executionDurationMinutes}});await outbox(tx,task.id,cycle,'ASSIGNMENT_ACCEPTED',{userId:request.auth.userId,assignmentId:assignment.id,waitingMilliseconds,acceptedWithinDeadline});return presentTask(await tx.task.findUnique({where:{id:task.id},include:includeCurrent}));
    }});
  },

  async reject(request, assignmentId, input, key) {
    return executeIdempotent(prisma,{actorId:request.auth.userId,key,payload:{assignmentId,...input},operation:async(tx)=>{
      const initial=await tx.taskAssignment.findUnique({where:{id:assignmentId},include:{cycle:{include:{task:true}}}});if(!initial)throw new AppError(404,'ASSIGNMENT_NOT_FOUND','Atribuição não encontrada.');
      const {task,cycle,assignment}=await lockCurrent(tx,initial.cycle.taskId);requireExpectedVersion(cycle,input.expectedVersion);transitionTo(cycle.status,'reject');
      if(!assignment||assignment.id!==assignmentId||assignment.userId!==request.auth.userId)throw conflict('ASSIGNMENT_NOT_CURRENT','A atribuição não é mais atual ou não pertence a você.');
      const now=new Date();
      const before = { acceptedAt: assignment.acceptedAt, acceptanceDeadlineAt: assignment.acceptanceDeadlineAt, executionDeadlineAt: assignment.executionDeadlineAt };
      await tx.taskAssignment.update({where:{id:assignment.id},data:{endedAt:now,endReason:'REJECTED'}});
      const cycleUpdateData = { status:'PENDING', version: { increment: 1 } };
      if(cycle.deadlinePolicy === 'RUNNING_CLOCK') {
        cycleUpdateData.deadlineAt = null;
        cycleUpdateData.acceptanceDeadlineAt = null;
        cycleUpdateData.executionDeadlineAt = null;
      }
      await tx.taskCycle.update({where:{id:cycle.id},data:cycleUpdateData});
      await audit(tx,request,{entityType:'TaskAssignment',entityId:assignment.id,action:'ASSIGNMENT_REJECTED',beforeJson:{...before,deadlineAt:cycle.deadlineAt},afterJson:{deadlineAt:null,endedAt:now,endReason:'REJECTED'},reason:input.reason});await outbox(tx,task.id,cycle,'ASSIGNMENT_REJECTED',{userId:request.auth.userId,assignmentId:assignment.id,previousAcceptedAt: before.acceptedAt,previousAcceptanceDeadlineAt: before.acceptanceDeadlineAt});return presentTask(await tx.task.findUnique({where:{id:task.id},include:includeCurrent}));
    }});
  },

  async complete(request,id,input,key){return executeIdempotent(prisma,{actorId:request.auth.userId,key,payload:{id,...input},operation:async(tx)=>{const{cycle,assignment}=await lockCurrent(tx,id);requireExpectedVersion(cycle,input.expectedVersion);transitionTo(cycle.status,'complete');if(!assignment||assignment.userId!==request.auth.userId)throw conflict('ASSIGNMENT_NOT_CURRENT','Somente o responsável atual pode concluir a tarefa.');if(cycle.requests.some((item)=>item.type==='RETURN'))throw conflict('PENDING_REQUEST_EXISTS','Há devolução pendente para esta atribuição.');await requireSettledDiligences(tx,[id]);const now=new Date();await closePendingRequests(tx,cycle.id,'CLOSED_BY_COMPLETION',request.auth.userId,now);await tx.taskAssignment.update({where:{id:assignment.id},data:{endedAt:now,endReason:'COMPLETED'}});await tx.taskCycle.update({where:{id:cycle.id},data:{status:'COMPLETED',completionText:input.completionText,closedAt:now,version:{increment:1}}});if(chatLockService){await chatLockService.applyCycleClosedLock(tx,id,cycle.id,request.auth.userId);}await audit(tx,request,{entityType:'TaskCycle',entityId:cycle.id,action:'TASK_COMPLETED',afterJson:{completionText:input.completionText,closedAt:now}});await outbox(tx,id,cycle,'TASK_COMPLETED',{userId:request.auth.userId});return presentTask(await tx.task.findUnique({where:{id},include:includeCurrent}));}})},

  async cancel(request,id,input,key){return executeIdempotent(prisma,{actorId:request.auth.userId,key,payload:{id,...input},operation:async(tx)=>{const{root,children}=await lockForCancellation(tx,id);await requireManagement(tx,request,root.task.teamId,input.reason);if (root.task.createdById !== request.auth.userId) { throw new AppError(403, 'FORBIDDEN', 'Somente o criador original pode cancelar a tarefa.'); }requireExpectedVersion(root.cycle,input.expectedVersion);transitionTo(root.cycle.status,'cancel');await requireSettledDiligences(tx,[id,...children.map((child)=>child.id)]);const now=new Date();for(const child of children){await closePendingRequests(tx,child.currentCycle.id,'CLOSED_BY_CANCELLATION',request.auth.userId,now);await tx.taskAssignment.updateMany({where:{cycleId:child.currentCycle.id,endedAt:null},data:{endedAt:now,endReason:'CANCELLED'}});await tx.taskCycle.update({where:{id:child.currentCycle.id},data:{status:'CANCELLED',closedAt:now,version:{increment:1}}});if(chatLockService){await chatLockService.applyCycleClosedLock(tx,child.id,child.currentCycle.id,request.auth.userId);}await audit(tx,request,{entityType:'TaskCycle',entityId:child.currentCycle.id,action:'SUBTASK_CANCELLED_WITH_PARENT',reason:input.reason});await tx.outboxEvent.create({data:{id:randomUUID(),eventType:'SUBTASK_CANCELLED_WITH_PARENT',payloadJson:{taskId:child.id,cycleId:child.currentCycle.id,parentTaskId:id},dedupeKey:`task:${child.id}:SUBTASK_CANCELLED_WITH_PARENT:${child.currentCycle.version+1}`}});}await closePendingRequests(tx,root.cycle.id,'CLOSED_BY_CANCELLATION',request.auth.userId,now);if(root.assignment)await tx.taskAssignment.update({where:{id:root.assignment.id},data:{endedAt:now,endReason:'CANCELLED'}});await tx.taskCycle.update({where:{id:root.cycle.id},data:{status:'CANCELLED',closedAt:now,version:{increment:1}}});if(chatLockService){await chatLockService.applyCycleClosedLock(tx,id,root.cycle.id,request.auth.userId);}await audit(tx,request,{entityType:'TaskCycle',entityId:root.cycle.id,action:'TASK_CANCELLED',afterJson:{closedAt:now,cancelledSubtasks:children.length},reason:input.reason});await outbox(tx,id,root.cycle,'TASK_CANCELLED');return presentTask(await tx.task.findUnique({where:{id},include:includeCurrent}));}})},

  async reopen(request,id,input,key){return restartCycle(prisma,request,id,input,key,'reopen',chatLockService)},

  async restore(request,id,input,key){return restartCycle(prisma,request,id,input,key,'restore',chatLockService)},
});
