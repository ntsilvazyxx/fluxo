  import { randomUUID } from 'node:crypto';
  import { AppError } from '../../shared/errors/app-error.js';
  import { runCriticalTransaction } from '../../infrastructure/database/transaction.js';
  import { hashPassword } from '../../shared/security/password.js';
  import { invalidateRecoveries } from '../auth/recovery-channel.js';
  import { lockSessionUser, revokeUserSessions } from '../auth/session.service.js';
  import { presentUser } from './user.presenter.js';

  const notFound = () => new AppError(404, 'USER_NOT_FOUND', 'Usuário não encontrado.');
  const visibleWhere = (actor) => actor.roleCode === 'MANAGER'
    ? { memberships: { some: { leftAt: null, team: { managers: { some: { userId: actor.userId, endedAt: null } } } } } }
    : actor.roleCode === 'TECHNICIAN' ? { id: actor.userId } : {};
  const audit = (tx, request, data) => tx.auditEvent.create({ data: { id: randomUUID(), actorId: request.auth.userId, correlationId: request.correlationId, ...data } });

  export const createUserService = ({ prisma }) => ({
    async list(actor, q) {
      const users = await prisma.user.findMany({ where: { deletedAt: null, ...visibleWhere(actor), ...(q ? { OR: [{ name: { contains: q } }, { emailNormalized: { contains: q.toLowerCase() } }] } : {}) }, include: { role: true }, orderBy: { name: 'asc' } });
      return users.map(presentUser);
    },
    async get(actor, id) {
      const user = await prisma.user.findFirst({ where: { id, deletedAt: null, ...visibleWhere(actor) }, include: { role: true } });
      if (!user) throw notFound();
      return presentUser(user);
    },
    async create(request, input) {
      if (request.auth.roleCode === 'SECRETARY' && !['MANAGER', 'TECHNICIAN'].includes(input.roleCode)) throw new AppError(403, 'FORBIDDEN_ROLE', 'O perfil informado não pode ser criado pelo Secretário.');
      const role = await prisma.role.findUnique({ where: { code: input.roleCode } });
      if (!role) throw new AppError(400, 'INVALID_ROLE', 'Perfil inválido.');
      const passwordHash = await hashPassword(input.password);
      return prisma.$transaction(async (tx) => {
        const user = await tx.user.create({ data: { id: randomUUID(), name: input.name, emailNormalized: input.email.trim().toLowerCase(), passwordHash, roleId: role.id }, include: { role: true } });
        await audit(tx, request, { entityType: 'User', entityId: user.id, action: 'USER_CREATED', afterJson: presentUser(user) });
        return presentUser(user);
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
