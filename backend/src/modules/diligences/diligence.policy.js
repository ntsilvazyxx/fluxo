import { AppError } from '../../shared/errors/app-error.js';

export const openStatuses = ['DRAFT', 'SENT', 'WAITING_RESPONSE', 'RESPONSE_RECORDED'];
export const accessConflict = (message) => new AppError(409, 'DILIGENCE_CONFLICT', message);

export function nextDiligenceState(current, event, { dueAt, now }) {
  if (event === 'CANCEL' && openStatuses.includes(current)) return 'CANCELLED';
  if (current === 'DRAFT' && event === 'SEND') return 'SENT';
  if (current === 'SENT' && event === 'RECEIVE') return 'WAITING_RESPONSE';
  if (['SENT', 'WAITING_RESPONSE'].includes(current)) {
    if (event === 'RESPOND') return 'RESPONSE_RECORDED';
    if (event === 'CLOSE_UNMET' && dueAt && now >= dueAt) return 'CLOSED_UNMET';
  }
  if (current === 'RESPONSE_RECORDED') {
    if (event === 'CLOSE_MET') return 'CLOSED_MET';
    if (event === 'CLOSE_UNMET') return 'CLOSED_UNMET';
  }
  throw accessConflict('O evento não está disponível para o estado atual.');
}

export function nextDiligenceStep(steps, sentCount, hasOpen) {
  if (hasOpen) throw accessConflict('Já há uma diligência aberta ou em rascunho.');
  const step = steps.find(({ position }) => position === sentCount + 1);
  if (!step?.days) throw accessConflict('A tarefa atingiu o limite configurado de diligências.');
  return step;
}
