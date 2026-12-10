  import { randomUUID } from 'node:crypto';
  import { AppError } from '../../shared/errors/app-error.js';
  import { runCriticalTransaction } from '../../infrastructure/database/transaction.js';
  import { hashPassword } from '../../shared/security/password.js';
  import { invalidateRecoveries } from '../auth/recovery-channel.js';
  import { lockSessionUser, revokeUserSessions } from '../auth/session.service.js';
  import { presentUser } from './user.presenter.js';

  const notFound = () => new AppError(404, 'USER_NOT_FOUND', 'Usuário não encontrado.');
  const teamNotFound = () => new AppError(404, 'TEAM_NOT_FOUND', 'Equipe não encontrada.');
  const visibleWhere = (actor) => actor.roleCode === 'MANAGER'
    ? { memberships: { some: { leftAt: null, team: { managers: { some: { userId: actor.userId, endedAt: null } } } } } }
    : actor.roleCode === 'TECHNICIAN' ? { id: actor.userId } : {};
  const userInclude = {
    role: true,
    memberships: {
      include: { team: { select: { id: true, name: true, isActive: true } } },
      orderBy: { joinedAt: 'desc' },
    },
    managedTeams: {
      include: { team: { select: { id: true, name: true, isActive: true } } },
      orderBy: { assignedAt: 'desc' },
    },
  };
  const audit = (tx, request, data) => tx.auditEvent.create({ data: { id: randomUUID(), actorId: request.auth.userId, correlationId: request.correlationId, ...data } });

  export const createUserService = ({ prisma }) => ({
    async list(actor, q) {
      const users = await prisma.user.findMany({ where: { deletedAt: null, ...visibleWhere(actor), ...(q ? { OR: [{ name: { contains: q } }, { emailNormalized: { contains: q.toLowerCase() } }] } : {}) }, include: userInclude, orderBy: { name: 'asc' } });
      return users.map(presentUser);
    },
    async get(actor, id) {
      const user = await prisma.user.findFirst({ where: { id, deletedAt: null, ...visibleWhere(actor) }, include: userInclude });
      if (!user) throw notFound();
      return presentUser(user);
    },
    async create(request, input) {
      if (request.auth.roleCode === 'SECRETARY' && !['MANAGER', 'TECHNICIAN'].includes(input.roleCode)) throw new AppError(403, 'FORBIDDEN_ROLE', 'O perfil informado não pode ser criado pelo Secretário.');
      const role = await prisma.role.findUnique({ where: { code: input.roleCode } });
      if (!role) throw new AppError(400, 'INVALID_ROLE', 'Perfil inválido.');
      const linkKind = input.teamLinkKind ?? 'member';
      if (input.teamId && linkKind === 'manager' && input.roleCode !== 'MANAGER') {
        throw new AppError(400, 'INVALID_MANAGER_ROLE', 'Somente usuários Gestor podem gerir equipes.');
      }
      const passwordHash = await hashPassword(input.password);
      return prisma.$transaction(async (tx) => {
        if (input.teamId) {
          const team = await tx.team.findFirst({ where: { id: input.teamId } });
          if (!team) throw teamNotFound();
          if (!team.isActive) throw new AppError(409, 'TEAM_INACTIVE', 'A equipe selecionada está inativa.');
        }
        const created = await tx.user.create({ data: { id: randomUUID(), name: input.name, emailNormalized: input.email.trim().toLowerCase(), passwordHash, roleId: role.id }, include: { role: true } });
        if (input.teamId) {
          const now = new Date();
          const link = linkKind === 'manager'
            ? await tx.teamManager.create({ data: { id: randomUUID(), teamId: input.teamId, userId: created.id, assignedAt: now } })
            : await tx.teamMember.create({ data: { id: randomUUID(), teamId: input.teamId, userId: created.id, joinedAt: now } });
          await audit(tx, request, {
            entityType: linkKind === 'manager' ? 'TeamManager' : 'TeamMember',
            entityId: link.id,
            action: linkKind === 'manager' ? 'TEAM_MANAGER_ASSIGNED' : 'TEAM_MEMBER_ASSIGNED',
            afterJson: { teamId: input.teamId, userId: created.id, roleCode: input.roleCode, source: 'USER_CREATE' },
          });
        }
        const fullUser = await tx.user.findUnique({ where: { id: created.id }, include: userInclude }) ?? created;
        const presented = presentUser(fullUser);
        await audit(tx, request, { entityType: 'User', entityId: created.id, action: 'USER_CREATED', afterJson: presented });
        return presented;
      });
    },
    async getTeamTransferImpact(actor, userId, { sourceLinkId, targetTeamId } = {}) {
      const user = await prisma.user.findFirst({ where: { id: userId, deletedAt: null }, include: userInclude });
      if (!user) throw notFound();
      const [awaitingAcceptance, inProgress, completed, openDiligences, pendingRequests] = await Promise.all([
        prisma.taskAssignment.count({
          where: { userId, endedAt: null, cycle: { closedAt: null, status: 'AWAITING_ACCEPTANCE', currentForTask: { is: { deletedAt: null } } } },
        }),
        prisma.taskAssignment.count({
          where: { userId, endedAt: null, cycle: { closedAt: null, status: 'IN_PROGRESS', currentForTask: { is: { deletedAt: null } } } },
        }),
        prisma.taskAssignment.count({
          where: { userId, endReason: 'COMPLETED', cycle: { status: 'COMPLETED', currentForTask: { is: { deletedAt: null } } } },
        }),
        prisma.taskDiligence ? prisma.taskDiligence.count({
          where: {
            status: { in: ['DRAFT', 'SENT', 'WAITING_RESPONSE', 'RESPONSE_RECORDED'] },
            cycle: { closedAt: null, assignments: { some: { userId, endedAt: null } }, currentForTask: { is: { deletedAt: null } } },
          },
        }) : 0,
        prisma.taskRequest ? prisma.taskRequest.count({
          where: {
            status: 'PENDING',
            cycle: { closedAt: null, assignments: { some: { userId, endedAt: null } }, currentForTask: { is: { deletedAt: null } } },
          },
        }) : 0,
      ]);

      const presented = presentUser(user);
      const sourceLink = sourceLinkId
        ? presented.teamLinks?.active.find((l) => l.id === sourceLinkId) ?? null
        : (presented.teamLinks?.active.length === 1 ? presented.teamLinks.active[0] : null);
      const alerts = [];
      if (sourceLink?.kind === 'manager') {
        const remainingManagers = await prisma.teamManager.count({
          where: { teamId: sourceLink.teamId, endedAt: null, userId: { not: userId } },
        });
        if (remainingManagers === 0) {
          alerts.push({
            code: 'LAST_ACTIVE_MANAGER',
            message: `A equipe "${sourceLink.teamName}" ficará sem gestor ativo após o encerramento deste vínculo.`,
          });
        }
        const pendingApprovals = prisma.taskRequest ? await prisma.taskRequest.count({
          where: { status: 'PENDING', cycle: { closedAt: null, task: { teamId: sourceLink.teamId, deletedAt: null } } },
        }) : 0;
        if (pendingApprovals > 0) {
          alerts.push({
            code: 'PENDING_TEAM_APPROVALS',
            message: `Há ${pendingApprovals} solicitação(ões) pendente(s) de aprovação na equipe "${sourceLink.teamName}".`,
          });
        }
      }
      if (targetTeamId && sourceLink && sourceLink.teamId === targetTeamId) {
        alerts.push({
          code: 'SAME_TEAM_SELECTED',
          message: 'A equipe de destino selecionada é a mesma do vínculo atual.',
        });
      }
      return {
        user: presented,
        sourceLink,
        counts: { awaitingAcceptance, inProgress, completed, openDiligences, pendingRequests },
        alerts,
      };
    },
    async addTeamLink(request, userId, { teamId, kind = 'member', reason }) {
      return runCriticalTransaction(prisma, async (tx) => {
        await lockSessionUser(tx, userId);
        const [team, user] = await Promise.all([
          tx.team.findFirst({ where: { id: teamId } }),
          tx.user.findFirst({ where: { id: userId, deletedAt: null }, include: userInclude }),
        ]);
        if (!team) throw teamNotFound();
        if (!team.isActive) throw new AppError(409, 'TEAM_INACTIVE', 'A equipe selecionada está inativa.');
        if (!user) throw notFound();
        if (!user.isActive) throw new AppError(409, 'USER_INACTIVE', 'Usuário inativo não pode receber novo vínculo de equipe.');
        if (kind === 'manager' && user.role.code !== 'MANAGER') {
          throw new AppError(400, 'INVALID_MANAGER_ROLE', 'Somente usuários Gestor podem gerir equipes.');
        }
        const existing = kind === 'manager'
          ? await tx.teamManager.findFirst({ where: { teamId, userId, endedAt: null } })
          : await tx.teamMember.findFirst({ where: { teamId, userId, leftAt: null } });
        if (existing) {
          throw new AppError(409, 'DUPLICATE_ACTIVE_TEAM_LINK', 'O usuário já possui este vínculo ativo com a equipe selecionada.');
        }
        const now = new Date();
        const link = kind === 'manager'
          ? await tx.teamManager.create({ data: { id: randomUUID(), teamId, userId, assignedAt: now } })
          : await tx.teamMember.create({ data: { id: randomUUID(), teamId, userId, joinedAt: now } });
        const revokedSessions = await revokeUserSessions(tx, userId);
        await audit(tx, request, {
          entityType: kind === 'manager' ? 'TeamManager' : 'TeamMember',
          entityId: link.id,
          action: kind === 'manager' ? 'TEAM_MANAGER_ASSIGNED' : 'TEAM_MEMBER_ASSIGNED',
          afterJson: { teamId, userId, kind, roleCode: user.role.code, revokedSessions, source: 'USER_MANAGEMENT' },
          reason: reason ?? 'Vínculo adicionado pelo gerenciamento de usuários.',
        });
        const updated = await tx.user.findFirst({ where: { id: userId }, include: userInclude });
        return { user: presentUser(updated), link };
      });
    },
    async transferTeam(request, userId, { sourceLinkId, targetTeamId, targetKind, reason }) {
      const hasOperatorReason = Boolean(reason?.trim());
      const resolvedReason = reason?.trim() || '[Sistema] Alteração técnica de vínculo de equipe pelo gerenciamento de usuários.';
      const reasonSource = hasOperatorReason ? 'OPERATOR' : 'SYSTEM_TECHNICAL';
      return runCriticalTransaction(prisma, async (tx) => {
        await lockSessionUser(tx, userId);
        const user = await tx.user.findFirst({ where: { id: userId, deletedAt: null }, include: userInclude });
        if (!user) throw notFound();
        const activeMembers = (user.memberships ?? []).filter((m) => m.leftAt === null).map((m) => ({ ...m, kind: 'member' }));
        const activeManagers = (user.managedTeams ?? []).filter((m) => m.endedAt === null).map((m) => ({ ...m, kind: 'manager' }));
        const activeLinks = [...activeManagers, ...activeMembers];

        let sourceLink = null;
        if (sourceLinkId) {
          sourceLink = activeLinks.find((l) => l.id === sourceLinkId) ?? null;
          if (!sourceLink) throw new AppError(404, 'ACTIVE_LINK_NOT_FOUND', 'Vínculo ativo não encontrado.');
        } else if (activeLinks.length > 1) {
          throw new AppError(409, 'MULTIPLE_ACTIVE_LINKS', 'O usuário possui múltiplos vínculos ativos. Selecione qual vínculo deseja alterar.');
        } else if (activeLinks.length === 1) {
          sourceLink = activeLinks[0];
        }

        let targetTeam = null;
        const resolvedKind = targetKind ?? sourceLink?.kind ?? 'member';
        if (targetTeamId) {
          if (!user.isActive) throw new AppError(409, 'USER_INACTIVE', 'Usuário inativo não pode ser transferido para nova equipe.');
          targetTeam = await tx.team.findFirst({ where: { id: targetTeamId } });
          if (!targetTeam) throw teamNotFound();
          if (!targetTeam.isActive) throw new AppError(409, 'TEAM_INACTIVE', 'A equipe de destino está inativa.');
          if (resolvedKind === 'manager' && user.role.code !== 'MANAGER') {
            throw new AppError(400, 'INVALID_MANAGER_ROLE', 'Somente usuários Gestor podem gerir equipes.');
          }
          if (sourceLink && sourceLink.teamId === targetTeamId && sourceLink.kind === resolvedKind) {
            throw new AppError(409, 'SAME_TEAM_LINK', 'O usuário já possui este mesmo vínculo ativo com a equipe selecionada.');
          }
          const duplicateOnTarget = resolvedKind === 'manager'
            ? await tx.teamManager.findFirst({ where: { teamId: targetTeamId, userId, endedAt: null, ...(sourceLink ? { id: { not: sourceLink.id } } : {}) } })
            : await tx.teamMember.findFirst({ where: { teamId: targetTeamId, userId, leftAt: null, ...(sourceLink ? { id: { not: sourceLink.id } } : {}) } });
          if (duplicateOnTarget) {
            throw new AppError(409, 'DUPLICATE_ACTIVE_TEAM_LINK', 'O usuário já possui vínculo ativo equivalente na equipe de destino.');
          }
        } else if (!sourceLink) {
          throw new AppError(404, 'ACTIVE_LINK_NOT_FOUND', 'Nenhum vínculo ativo encontrado para encerrar.');
        }

        const now = new Date();
        if (sourceLink) {
          if (sourceLink.kind === 'manager') {
            await tx.teamManager.update({ where: { id: sourceLink.id }, data: { endedAt: now } });
            await audit(tx, request, {
              entityType: 'TeamManager',
              entityId: sourceLink.id,
              action: 'TEAM_MANAGER_ENDED',
              beforeJson: { teamId: sourceLink.teamId, userId, assignedAt: sourceLink.assignedAt },
              afterJson: { endedAt: now, targetTeamId: targetTeamId ?? null },
              reason: resolvedReason,
            });
          } else {
            await tx.teamMember.update({ where: { id: sourceLink.id }, data: { leftAt: now } });
            await audit(tx, request, {
              entityType: 'TeamMember',
              entityId: sourceLink.id,
              action: 'TEAM_MEMBER_ENDED',
              beforeJson: { teamId: sourceLink.teamId, userId, joinedAt: sourceLink.joinedAt },
              afterJson: { leftAt: now, targetTeamId: targetTeamId ?? null },
              reason: resolvedReason,
            });
          }
        }

        let createdLink = null;
        if (targetTeam) {
          createdLink = resolvedKind === 'manager'
            ? await tx.teamManager.create({ data: { id: randomUUID(), teamId: targetTeam.id, userId, assignedAt: now } })
            : await tx.teamMember.create({ data: { id: randomUUID(), teamId: targetTeam.id, userId, joinedAt: now } });
          await audit(tx, request, {
            entityType: resolvedKind === 'manager' ? 'TeamManager' : 'TeamMember',
            entityId: createdLink.id,
            action: resolvedKind === 'manager' ? 'TEAM_MANAGER_ASSIGNED' : 'TEAM_MEMBER_ASSIGNED',
            afterJson: { teamId: targetTeam.id, userId, kind: resolvedKind, previousLinkId: sourceLink?.id ?? null },
            reason: resolvedReason,
          });
        }

        const revokedSessions = await revokeUserSessions(tx, userId);
        await audit(tx, request, {
          entityType: 'User',
          entityId: userId,
          action: 'USER_TEAM_CHANGED',
          beforeJson: sourceLink ? { linkId: sourceLink.id, teamId: sourceLink.teamId, kind: sourceLink.kind } : null,
          afterJson: {
            newLinkId: createdLink?.id ?? null,
            newTeamId: targetTeam?.id ?? null,
            kind: targetTeam ? resolvedKind : null,
            roleCode: user.role.code,
            revokedSessions,
            reasonSource,
          },
          reason: resolvedReason,
        });

        const updated = await tx.user.findFirst({ where: { id: userId }, include: userInclude });
        return {
          user: presentUser(updated),
          endedLinkId: sourceLink?.id ?? null,
          createdLinkId: createdLink?.id ?? null,
          revokedSessions,
        };
      });
    },
    async update(request, id, input) {
      if (input.isActive === false && id === request.auth.userId) throw new AppError(422, 'CANNOT_DEACTIVATE_SELF', 'O administrador não pode inativar a própria conta.');
      return runCriticalTransaction(prisma, async (tx) => {
        await lockSessionUser(tx, id);
        const current = await tx.user.findFirst({ where: { id, deletedAt: null }, include: { role: true } });
        if (!current) throw notFound();
        const role = input.roleCode ? await tx.role.findUnique({ where: { code: input.roleCode } }) : null;
        const emailNormalized = input.email?.trim().toLowerCase();
        const emailChanged = emailNormalized !== undefined && emailNormalized !== current.emailNormalized;
        const updated = await tx.user.update({
          where: { id },
          data: {
            ...(input.name ? { name: input.name } : {}),
            ...(emailChanged ? { emailNormalized, recoveryEmailVerified: null, recoveryEmailVerifiedAt: null } : {}),
            ...(role ? { roleId: role.id } : {}),
            ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
            version: { increment: 1 },
          },
          include: { role: true },
        }).catch((error) => {
          if (emailChanged && error?.code === 'P2002') {
            throw new AppError(409, 'EMAIL_ALREADY_IN_USE', 'Este e-mail já está cadastrado.');
          }
          throw error;
        });
        const roleChanged = updated.role.id !== current.role.id;
        const afterJson = presentUser(updated);
        if (emailChanged) await invalidateRecoveries(tx, id, new Date());
        if (emailChanged || roleChanged || input.isActive === false) {
          afterJson.revokedSessions = await revokeUserSessions(tx, id);
        }
        await audit(tx, request, { entityType: 'User', entityId: id, action: 'USER_UPDATED', beforeJson: presentUser(current), afterJson, reason: input.reason });
        return presentUser(updated);
      });
    },
  });
