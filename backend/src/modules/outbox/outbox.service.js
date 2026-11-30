import { createHash, randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { unseal } from '../../shared/security/auth-secrets.js';
import { matchesRecoveryChannel } from '../auth/recovery-channel.js';

const NOTIFICATION_EVENTS = new Set([
  'TASK_ASSIGNED',
  'TASK_REASSIGNED',
  'ASSIGNMENT_ACCEPTED',
  'ASSIGNMENT_REJECTED',
  'TASK_REQUEST_CREATED',
  'TASK_REQUEST_APPROVED',
  'TASK_REQUEST_DENIED',
  'RETURN_REQUESTED',
  'EXTENSION_REQUESTED',
  'RETURN_APPROVED',
  'RETURN_DENIED',
  'EXTENSION_APPROVED',
  'EXTENSION_DENIED',
  'DEADLINE_CHANGED',
  'TASK_COMPLETED',
  'TASK_CANCELLED',
  'TASK_REOPENED',
  'TASK_RESTORED',
  'TASK_DEADLINE_SOON',
  'TASK_OVERDUE',
]);

export const createOutboxService = ({ emailSender, config = env }) => {
  const recipientsForEvent = async (tx, eventType, payload) => {
    const recipients = new Set();

    const addUser = (userId) => { if (userId) recipients.add(userId); };
    addUser(payload.userId);

    switch (eventType) {
      case 'TASK_ASSIGNED':
      case 'TASK_REASSIGNED': {
        addUser(payload.userId);
        const assignment = await tx.taskAssignment.findUnique({
          where: { id: payload.assignmentId },
          select: { userId: true },
        });
        addUser(assignment?.userId);
        break;
      }
      case 'ASSIGNMENT_ACCEPTED':
      case 'ASSIGNMENT_REJECTED': {
        const assignment = await tx.taskAssignment.findUnique({
          where: { id: payload.assignmentId },
          select: { userId: true },
        });
        addUser(assignment?.userId);
        break;
      }
      case 'TASK_REQUEST_CREATED':
      case 'TASK_REQUEST_APPROVED':
      case 'TASK_REQUEST_DENIED':
      case 'RETURN_REQUESTED':
      case 'EXTENSION_REQUESTED':
      case 'RETURN_APPROVED':
      case 'RETURN_DENIED':
      case 'EXTENSION_APPROVED':
      case 'EXTENSION_DENIED': {
        const request = await tx.taskRequest.findUnique({
          where: { id: payload.requestId },
          select: {
            assignment: { select: { userId: true } },
            decidedById: true,
            cycle: {
              select: {
                task: {
                  select: {
                    createdById: true,
                    team: { select: { managers: { where: { endedAt: null }, select: { userId: true } } } },
                  },
                },
              },
            },
          },
        });
        addUser(request?.assignment?.userId);
        addUser(request?.decidedById);
        if (['RETURN_REQUESTED', 'EXTENSION_REQUESTED', 'TASK_REQUEST_CREATED'].includes(eventType)) {
          addUser(request?.cycle?.task?.createdById);
          request?.cycle?.task?.team?.managers?.forEach((m) => addUser(m.userId));
        }
        break;
      }
      case 'DEADLINE_CHANGED': {
        const cycle = await tx.taskCycle.findUnique({
          where: { id: payload.cycleId },
          select: {
            assignments: { where: { endedAt: null }, select: { userId: true } },
          },
        });
        cycle?.assignments.forEach((a) => addUser(a.userId));
        break;
      }
      case 'TASK_COMPLETED':
      case 'TASK_CANCELLED':
      case 'TASK_REOPENED':
      case 'TASK_RESTORED': {
        const cycle = await tx.taskCycle.findUnique({
          where: { id: payload.cycleId },
          select: {
            assignments: { where: { endedAt: null }, select: { userId: true } },
            task: {
              select: {
                createdById: true,
                team: { select: { managers: { where: { endedAt: null }, select: { userId: true } } } },
              },
            },
          },
        });
        cycle?.assignments.forEach((a) => addUser(a.userId));
        addUser(cycle?.task?.createdById);
        if (['TASK_COMPLETED', 'TASK_REOPENED'].includes(eventType)) {
          cycle?.task?.team?.managers?.forEach((m) => addUser(m.userId));
        }
        if (payload.previousCycleId) {
          const prevCycle = await tx.taskCycle.findUnique({
            where: { id: payload.previousCycleId },
            select: { assignments: { orderBy: { assignedAt: 'desc' }, take: 1, select: { userId: true } } },
          });
          prevCycle?.assignments?.forEach((a) => addUser(a.userId));
        }
        break;
      }
      case 'TASK_DEADLINE_SOON':
      case 'TASK_OVERDUE': {
        const cycle = await tx.taskCycle.findUnique({
          where: { id: payload.cycleId },
          select: {
            assignments: { where: { endedAt: null }, select: { userId: true } },
          },
        });
        cycle?.assignments.forEach((a) => addUser(a.userId));
        break;
      }
    }

    return [...recipients];
  };

  const titleForEvent = (eventType, _payload) => {
    const titles = {
      TASK_ASSIGNED: 'Nova atribuição de tarefa',
      TASK_REASSIGNED: 'Tarefa reatribuída',
      ASSIGNMENT_ACCEPTED: 'Atribuição aceita',
      ASSIGNMENT_REJECTED: 'Atribuição rejeitada',
      TASK_REQUEST_CREATED: 'Solicitação de devolução ou prorrogação',
      TASK_REQUEST_APPROVED: 'Solicitação aprovada',
      TASK_REQUEST_DENIED: 'Solicitação negada',
      RETURN_REQUESTED: 'Solicitação de devolução',
      EXTENSION_REQUESTED: 'Solicitação de prorrogação de prazo',
      RETURN_APPROVED: 'Devolução de tarefa aprovada',
      RETURN_DENIED: 'Devolução de tarefa negada',
      EXTENSION_APPROVED: 'Prorrogação de prazo aprovada',
      EXTENSION_DENIED: 'Prorrogação de prazo negada',
      DEADLINE_CHANGED: 'Prazo alterado',
      TASK_COMPLETED: 'Tarefa concluída',
      TASK_CANCELLED: 'Tarefa cancelada',
      TASK_REOPENED: 'Tarefa reaberta',
      TASK_RESTORED: 'Tarefa restaurada',
      TASK_DEADLINE_SOON: 'Prazo se aproximando',
      TASK_OVERDUE: 'Tarefa atrasada',
    };
    return titles[eventType] || 'Notificação';
  };

  const bodyForEvent = (eventType, payload, appBaseUrl) => {
    const taskUrl = `${appBaseUrl}/kanban/tarefas/${payload.taskId}`;
    const bodies = {
      TASK_ASSIGNED: `Você foi atribuído à tarefa #${payload.publicNumber ?? payload.taskId}. ${payload.reason ?? ''} Acesse: ${taskUrl}`,
      TASK_REASSIGNED: `A tarefa #${payload.publicNumber ?? payload.taskId} foi reatribuída para você. ${payload.reason ?? ''} Acesse: ${taskUrl}`,
      ASSIGNMENT_ACCEPTED: `Você aceitou a atribuição da tarefa #${payload.publicNumber ?? payload.taskId}. Acesse: ${taskUrl}`,
      ASSIGNMENT_REJECTED: `Você rejeitou a atribuição da tarefa #${payload.publicNumber ?? payload.taskId}. Motivo: ${payload.reason ?? ''} Acesse: ${taskUrl}`,
      TASK_REQUEST_CREATED: `Nova solicitação para a tarefa #${payload.publicNumber ?? payload.taskId}: ${payload.requestType}. Motivo: ${payload.reason ?? ''} Acesse: ${taskUrl}`,
      TASK_REQUEST_APPROVED: `Solicitação aprovada para a tarefa #${payload.publicNumber ?? payload.taskId}. Acesse: ${taskUrl}`,
      TASK_REQUEST_DENIED: `Solicitação negada para a tarefa #${payload.publicNumber ?? payload.taskId}. Motivo: ${payload.decisionReason ?? ''} Acesse: ${taskUrl}`,
      RETURN_REQUESTED: `Devolução solicitada para a tarefa #${payload.publicNumber ?? payload.taskId}. Acesse: ${taskUrl}`,
      EXTENSION_REQUESTED: `Prorrogação de prazo solicitada para a tarefa #${payload.publicNumber ?? payload.taskId}. Acesse: ${taskUrl}`,
      RETURN_APPROVED: `A devolução da tarefa #${payload.publicNumber ?? payload.taskId} foi aprovada. Acesse: ${taskUrl}`,
      RETURN_DENIED: `A devolução da tarefa #${payload.publicNumber ?? payload.taskId} foi negada. Acesse: ${taskUrl}`,
      EXTENSION_APPROVED: `A prorrogação da tarefa #${payload.publicNumber ?? payload.taskId} foi aprovada. Acesse: ${taskUrl}`,
      EXTENSION_DENIED: `A prorrogação da tarefa #${payload.publicNumber ?? payload.taskId} foi negada. Acesse: ${taskUrl}`,
      DEADLINE_CHANGED: `O prazo da tarefa #${payload.publicNumber ?? payload.taskId} foi alterado. Acesse: ${taskUrl}`,
      TASK_COMPLETED: `A tarefa #${payload.publicNumber ?? payload.taskId} foi concluída. Acesse: ${taskUrl}`,
      TASK_CANCELLED: `A tarefa #${payload.publicNumber ?? payload.taskId} foi cancelada. Motivo: ${payload.reason ?? ''} Acesse: ${taskUrl}`,
      TASK_REOPENED: `A tarefa #${payload.publicNumber ?? payload.taskId} foi reaberta. Acesse: ${taskUrl}`,
      TASK_RESTORED: `A tarefa #${payload.publicNumber ?? payload.taskId} foi restaurada. Acesse: ${taskUrl}`,
      TASK_DEADLINE_SOON: `O prazo da tarefa #${payload.publicNumber ?? payload.taskId} se aproxima (${payload.deadlineAt}). Acesse: ${taskUrl}`,
      TASK_OVERDUE: `A tarefa #${payload.publicNumber ?? payload.taskId} está atrasada desde ${payload.deadlineAt}. Acesse: ${taskUrl}`,
    };
    return bodies[eventType] || `Notificação para a tarefa ${payload.taskId}.`;
  };

  const processEvent = async (tx, event) => {
    const { eventType, payloadJson } = event;
    const payload = payloadJson ?? {};
    if (eventType === 'PASSWORD_RESET_REQUESTED') {
      const reset = await tx.passwordResetToken.findUnique({ where: { id: payload.resetId }, include: { user: true } });
      if (!reset || reset.usedAt || reset.expiresAt <= new Date() || !matchesRecoveryChannel(reset.user, reset)) {
        return { processed: true, skipped: true };
      }
      // Disabled SMTP never consumes a reset as successfully delivered.
      if (emailSender.testMode) throw new Error('Entrega de recuperação indisponível.');
      const token = unseal(payload.tokenCiphertext, reset.id, config);
      if (createHash('sha256').update(token).digest('hex') !== reset.tokenHash) throw new Error('Mensagem de recuperação inválida.');
      const recipient = reset.recoveryEmail;
      const delivery = await tx.emailDelivery.upsert({ where: { outboxEventId_recipient: { outboxEventId: event.id, recipient } }, update: {}, create: { id: randomUUID(), outboxEventId: event.id, recipient, status: 'PENDING' } });
      if (delivery.status === 'SENT') return { processed: true };
      const result = await emailSender.send({ to: recipient, subject: 'SEAF — Recuperação de acesso', body: `Para redefinir sua senha, acesse ${config.appBaseUrl}/recuperar-senha#token=${encodeURIComponent(token)} . O link é temporário e de uso único. Se não solicitou, ignore esta mensagem.` });
      await tx.emailDelivery.update({ where: { id: delivery.id }, data: { status: result.status, attemptCount: { increment: 1 }, lastError: result.lastError, sentAt: result.sentAt } });
      if (result.status !== 'SENT') throw new Error('Falha na entrega de recuperação.');
      return { processed: true };
    }
    const appBaseUrl = config.appBaseUrl;

    if (!NOTIFICATION_EVENTS.has(eventType)) return { processed: true, skipped: true };

    const recipients = await recipientsForEvent(tx, eventType, payload);
    const title = titleForEvent(eventType, payload);
    const body = bodyForEvent(eventType, payload, appBaseUrl);

    for (const userId of recipients) {
      const preference = await tx.notificationPreference.findUnique({
        where: { userId_notificationType: { userId, notificationType: eventType } },
      });
      const internalEnabled = preference ? preference.internalEnabled : true;
      const emailEnabled = preference ? preference.emailEnabled : true;

      if (internalEnabled) {
        await tx.notification.upsert({
          where: { id: notificationId(event.id, userId) },
          update: {},
          create: {
            id: notificationId(event.id, userId),
            userId,
            type: eventType,
            title,
            body,
            entityType: 'Task',
            entityId: payload.taskId,
          },
        });
      }

      if (emailEnabled) {
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: { emailNormalized: true, name: true },
        });
        if (user?.emailNormalized) {
          const existing = await tx.emailDelivery.upsert({
            where: { outboxEventId_recipient: { outboxEventId: event.id, recipient: user.emailNormalized } },
            update: {},
            create: { id: randomUUID(), outboxEventId: event.id, recipient: user.emailNormalized, status: 'PENDING', attemptCount: 0 },
          });
          if (existing.status === 'SENT') continue;
          const delivery = await emailSender.send({
            to: user.emailNormalized,
            subject: title,
            body,
          });
          await tx.emailDelivery.update({
            where: { id: existing.id },
            data: {
              status: delivery.status,
              attemptCount: { increment: 1 },
              lastError: delivery.lastError,
              sentAt: delivery.sentAt,
            },
          });
          if (delivery.status === 'FAILED') throw new Error(delivery.lastError ?? 'Falha ao enviar e-mail.');
        }
      }
    }

    return { processed: true, recipients: recipients.length };
  };

  const claimEvent = async (prisma, filter = {}) => {
    const now = new Date();
    return prisma.$transaction(async (tx) => {
      const event = await tx.outboxEvent.findFirst({
        where: { AND: [{ status: 'PENDING', OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] }, filter] },
        orderBy: { createdAt: 'asc' },
      });
      if (!event) return null;
      const claimed = await tx.outboxEvent.updateMany({
        where: { id: event.id, status: 'PENDING' },
        data: { status: 'PROCESSING', claimedAt: now, attempts: { increment: 1 } },
      });
      if (claimed.count !== 1) return null;
      return tx.outboxEvent.findUnique({ where: { id: event.id } });
    });
  };

  const completeEvent = async (prisma, eventId, success, errorMessage) => {
    const now = new Date();
    if (success) {
      return prisma.outboxEvent.update({
        where: { id: eventId },
        data: { status: 'PROCESSED', processedAt: now },
      });
    }

    const event = await prisma.outboxEvent.findUnique({ where: { id: eventId } });
    const attempts = event?.attempts ?? 0;
    const maxAttempts = 5;

    if (attempts >= maxAttempts) {
      return prisma.outboxEvent.update({
        where: { id: eventId },
        data: {
          status: 'FAILED',
          lastError: errorMessage,
          processedAt: now,
        },
      });
    }

    const backoffMs = Math.min(1000 * 2 ** attempts, 3600000);
    return prisma.outboxEvent.update({
      where: { id: eventId },
      data: {
        status: 'PENDING',
        nextAttemptAt: new Date(Date.now() + backoffMs),
        claimedAt: null,
        lastError: errorMessage,
      },
    });
  };

  const recoverOrphaned = async (prisma) => {
    const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000);
    return prisma.outboxEvent.updateMany({
      where: {
        status: 'PROCESSING',
        claimedAt: { lt: thirtyMinutesAgo },
      },
      data: {
        status: 'PENDING',
        claimedAt: null,
      },
    });
  };

  return { processEvent, claimEvent, completeEvent, recoverOrphaned };
};

const notificationId = (eventId, userId) => {
  const hex = createHash('sha256').update(`${eventId}:${userId}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};
