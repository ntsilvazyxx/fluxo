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

/**
 * Calcula os milissegundos líquidos de [startAt, endAt] que NÃO se sobrepõem
 * a outros intervalos de suspensão já vigentes no mesmo ciclo, evitando
 * contagem dupla quando há afastamento ou devolução simultânea.
 */
export function netSuspensionMilliseconds(startAt, endAt, otherIntervals = []) {
  const start = startAt.getTime();
  const end = endAt.getTime();
  if (end <= start) return 0;

  const overlaps = otherIntervals
    .map((item) => [
      Math.max(start, item.startAt.getTime()),
      Math.min(end, item.endAt ? item.endAt.getTime() : end),
    ])
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);

  let covered = 0;
  let curStart = null;
  let curEnd = null;
  for (const [s, e] of overlaps) {
    if (curStart === null) {
      curStart = s;
      curEnd = e;
    } else if (s <= curEnd) {
      curEnd = Math.max(curEnd, e);
    } else {
      covered += curEnd - curStart;
      curStart = s;
      curEnd = e;
    }
  }
  if (curStart !== null) covered += curEnd - curStart;
  return Math.max(0, end - start - covered);
}
