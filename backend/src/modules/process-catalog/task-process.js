import { AppError } from '../../shared/errors/app-error.js';
import { addAdministrativeDays } from '../deadline/administrative-clock.js';

const ruleDetails = { steps: { orderBy: { position: 'asc' } }, action: { include: { processType: { include: { category: true } } } } };
const unavailable = (message) => new AppError(422, 'TASK_PROCESS_RULE_UNAVAILABLE', message);
const calendarDetails = { calendar: true, schedules: true, exceptions: true };

export async function bindProcess(tx, { taskId, teamId, process: input, now }) {
  const [schema] = await tx.$queryRaw`SELECT TABLE_NAME AS name FROM information_schema.TABLES
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='task_process_bindings'`;
  if (!schema) throw new AppError(503, 'PROCESS_CATALOG_UNAVAILABLE', 'As tarefas de processo aguardam migração.');
  const norm = await tx.administrativeRuleVersion.findFirst({
    where: {
      actionId: input.actionId, status: 'APPROVED', fictional: process.env.FLUXO_ENV === 'HML',
      pendingDefinition: null, effectiveFrom: { lte: now },
    },
    orderBy: [{ effectiveFrom: 'desc' }, { revision: 'desc' }],
    include: ruleDetails,
  });
  if (!norm || !norm.analysisDays || norm.steps.some((step) => !step.days)) throw unavailable('A ação não tem regra vigente aplicável.');
  if (norm.startEvent === 'ANALYST_DISPATCHED') throw unavailable('Esta ação exige registro de envio pelo analista.');
  const workCalendar = await tx.workCalendar.findUnique({
    where: { teamId }, include: { activeVersion: { include: calendarDetails } },
  });
  const calendar = workCalendar?.activeVersion;
  if (!calendar) throw unavailable('A equipe precisa de um calendário vigente.');
  const startedAt = norm.startEvent === 'FORWARDED_TO_ANALYST' ? now : null;
  const validityEndsAt = input.validityEndsAt ? new Date(input.validityEndsAt) : null;
  if (norm.validityLeadDays && (!validityEndsAt || validityEndsAt <= now)) throw unavailable('Informe a data futura de fim da vigência.');
  await tx.taskProcessBinding.create({ data: {
    taskId, ruleVersionId: norm.id, calendarVersionId: calendar.id, incidenceAt: now,
    analysisStartAt: startedAt, originalDeadlineAt: startedAt ? addAdministrativeDays({
      start: startedAt, days: norm.analysisDays, version: calendar, unit: norm.unit,
    }) : null,
    validityEndsAt,
  } });
  return { ruleVersionId: norm.id, calendarVersionId: calendar.id };
}

export async function startProcessOnAcceptance(tx, taskId, now) {
  if (!tx.taskProcessBinding) return;
  const [schema] = await tx.$queryRaw`SELECT TABLE_NAME AS name FROM information_schema.TABLES
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='task_process_bindings'`;
  if (!schema) return;
  const link = await tx.taskProcessBinding.findUnique({
    where: { taskId },
    include: { ruleVersion: true, calendarVersion: { include: calendarDetails } },
  });
  if (!link || link.analysisStartAt || link.ruleVersion.startEvent !== 'ANALYST_RECEIVED') return;
  const originalDeadlineAt = addAdministrativeDays({
    start: now, days: link.ruleVersion.analysisDays, version: link.calendarVersion, unit: link.ruleVersion.unit,
  });
  await tx.taskProcessBinding.update({ where: { taskId }, data: { analysisStartAt: now, originalDeadlineAt } });
}
