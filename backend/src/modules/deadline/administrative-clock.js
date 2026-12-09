import { DateTime } from 'luxon';
import { periodsForDate } from '../time-accounting/time-accounting.js';

function localDay(instant, version) {
  if (!(instant instanceof Date)) throw new TypeError('Informe um instante válido.');
  const day = DateTime.fromJSDate(instant, { zone: version.calendar.timezone }).startOf('day');
  if (!day.isValid) throw new RangeError('Data ou timezone inválido.');
  return day;
}

const eligible = (day, version, unit) => unit === 'CALENDAR_DAYS' || periodsForDate(version, day).length > 0;
function validateUnit(unit) {
  if (!['CALENDAR_DAYS', 'BUSINESS_DAYS'].includes(unit)) throw new RangeError('Unidade administrativa inválida.');
}

export function addAdministrativeDays({ start, days, version, unit }) {
  validateUnit(unit);
  if (!Number.isSafeInteger(days) || days < 0 || days > 3660) throw new RangeError('Quantidade de dias inválida.');
  let day = localDay(start, version);
  let remaining = days;
  for (let checked = 0; remaining && checked < 36600; checked++) {
    day = day.plus({ days: 1 });
    if (eligible(day, version, unit)) remaining--;
  }
  if (remaining) throw new RangeError('O calendário não possui dias elegíveis suficientes.');
  return day.endOf('day').toJSDate();
}

export function administrativeValidity({ endsAt, leadDays, noticeDays, version, observedAt }) {
  if (!Number.isSafeInteger(leadDays) || leadDays < 1 || leadDays > 3660 ||
    !Number.isSafeInteger(noticeDays) || noticeDays < 0) throw new RangeError('Antecedência inválida.');
  const end = localDay(endsAt, version);
  const manifestation = end.minus({ days: leadDays }).endOf('day');
  const notice = manifestation.startOf('day').minus({ days: noticeDays });
  return {
    manifestationDeadline: manifestation.toJSDate(),
    risk: observedAt >= notice.toJSDate(),
    expired: observedAt > manifestation.toJSDate(),
  };
}

export function administrativeBalance({ start, observedAt, days, version, unit, suspensions }) {
  validateUnit(unit);
  if (!Number.isSafeInteger(days) || days < 1 || days > 3660) throw new RangeError('Prazo original inválido.');
  const initialDay = localDay(start, version);
  const lastDay = localDay(observedAt, version);
  if (observedAt < start) throw new RangeError('Observação anterior ao marco inicial.');
  const pauses = suspensions.map(({ startAt, endAt }) => {
    if (endAt && endAt < startAt) throw new RangeError('Suspensão com intervalo invertido.');
    return { start: localDay(startAt, version), end: endAt ? localDay(endAt, version) : null };
  });
  let remaining = days;
  for (let day = initialDay.plus({ days: 1 }); day <= lastDay && remaining; day = day.plus({ days: 1 })) {
    // A data do início do evento encerra o consumo anterior. A data da
    // resposta é excluída, pois passa a ser o novo marco da contagem.
    const paused = pauses.some((pause) => day > pause.start && (!pause.end || day <= pause.end));
    if (!paused && eligible(day, version, unit)) remaining--;
  }

  const suspended = suspensions.some(({ startAt, endAt }) => startAt <= observedAt && (!endAt || observedAt < endAt));
  const elapsedSuspension = pauses.some(({ start }) => start <= lastDay);

  // Quem persiste o relógio deve manter a data de vencimento já alcançada,
  // inclusive quando o saldo calculado for zero.
  const projectedDeadline = suspended || remaining === 0 ? null : addAdministrativeDays({
    start: elapsedSuspension ? observedAt : start,
    days: elapsedSuspension ? remaining : days,
    version, unit,
  });
  return { remaining, suspended, projectedDeadline };
}
