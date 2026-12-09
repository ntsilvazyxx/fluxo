import { AppError } from '../../shared/errors/app-error.js';

export const LEAVE_TYPES = ['VACATION', 'PRIZE_LEAVE', 'HEALTH', 'ADMINISTRATIVE'];
export const REDISTRIBUTION_REASONS = [
  'LEGAL_DEADLINE_RISK',
  'VALIDITY_TERM_RISK',
  'ELECTORAL_RESTRICTION',
  'OTHER_AUTHORIZED',
];

export function assertLeaveTransition(record, action) {
  if (!record) throw new AppError(404, 'ADMINISTRATIVE_LEAVE_NOT_FOUND', 'Afastamento não encontrado.');
  if (action === 'RETURN' && record.returnedAt) {
    throw new AppError(409, 'ADMINISTRATIVE_LEAVE_ALREADY_RETURNED', 'O afastamento já foi encerrado.');
  }
  if (action === 'REASSIGN' && record.returnedAt) {
    throw new AppError(409, 'ADMINISTRATIVE_LEAVE_CLOSED', 'Não é possível redistribuir um afastamento encerrado.');
  }
  return true;
}

export function validateExceptionalRedistribution(input) {
  if (!REDISTRIBUTION_REASONS.includes(input.risk)) {
    throw new AppError(422, 'INVALID_REDISTRIBUTION_RISK', 'Informe uma hipótese excepcional autorizada.');
  }
  if (!input.reason?.trim()) {
    throw new AppError(422, 'REDISTRIBUTION_REASON_REQUIRED', 'A redistribuição excepcional exige justificativa.');
  }
  if (!input.authorizationReference?.trim()) {
    throw new AppError(422, 'REDISTRIBUTION_AUTHORIZATION_REQUIRED', 'A redistribuição exige referência de autorização.');
  }
  if (input.restartDeadline && !input.restartReason?.trim()) {
    throw new AppError(422, 'DEADLINE_RESTART_REASON_REQUIRED', 'Reiniciar prazo exige justificativa específica.');
  }
  return true;
}
