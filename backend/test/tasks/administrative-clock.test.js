import assert from 'node:assert/strict';
import test from 'node:test';
import { addAdministrativeDays, administrativeBalance, administrativeValidity } from '../../src/modules/deadline/administrative-clock.js';

const date = (day) => new Date(day + 'T13:00:00Z');
const iso = (value) => value.toISOString().slice(0, 10);
const version = {
  calendar: { timezone: 'UTC' },
  schedules: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, startMinute: 480, endMinute: 720 })),
  exceptions: [{ type: 'HOLIDAY', localDate: date('2026-12-07') }],
};
const unit = 'BUSINESS_DAYS';

test('dias úteis excluem o marco e pulam fim de semana e feriado', () => {
  assert.equal(iso(addAdministrativeDays({ start: date('2026-12-04'), days: 2, version, unit })), '2026-12-09');
  assert.equal(iso(addAdministrativeDays({ start: date('2026-12-04'), days: 2, version, unit: 'CALENDAR_DAYS' })), '2026-12-06');
});

test('resposta antecipada preserva os 11 dias e retoma no próximo dia útil', () => {
  const values = { start: date('2026-12-07'), days: 15, version, unit };
  const pause = { startAt: date('2026-12-11'), endAt: null };
  assert.deepEqual(administrativeBalance({ ...values, observedAt: pause.startAt, suspensions: [pause] }),
    { remaining: 11, suspended: true, projectedDeadline: null });
  const answer = date('2026-12-16');
  const resumed = administrativeBalance({ ...values, observedAt: answer, suspensions: [{ ...pause, endAt: answer }] });
  assert.equal(resumed.remaining, 11);
  assert.equal(resumed.suspended, false);
  assert.equal(iso(resumed.projectedDeadline), '2026-12-31');
});

test('vigência mantém o limite de manifestação mesmo com análise suspensa', () => {
  const endsAt = date('2026-12-12');
  const observedAt = date('2026-12-10');
  const rule = { leadDays: 1, noticeDays: 2, version };
  const validity = administrativeValidity({ ...rule, endsAt, observedAt });
  assert.equal(iso(validity.manifestationDeadline), '2026-12-11');
  assert.equal(validity.risk, true);
  assert.equal(validity.expired, false);
  assert.equal(administrativeValidity({ ...rule, endsAt, observedAt: date('2026-12-12') }).expired, true);
});

test('suspensões sobrepostas são unificadas e uma causa ativa impede a retomada', () => {
  const values = { start: date('2026-12-07'), days: 15, version, unit, observedAt: date('2026-12-16') };
  const suspension = { startAt: date('2026-12-11'), endAt: values.observedAt };
  const leave = { startAt: date('2026-12-14'), endAt: null };
  const overlapping = administrativeBalance({ ...values, suspensions: [suspension, leave] });
  assert.equal(overlapping.remaining, 11);
  assert.equal(overlapping.suspended, true);
});

test('retoma após o último impedimento com o mesmo saldo da união dos períodos', () => {
  const values = { start: date('2026-12-07'), days: 15, version, unit, observedAt: date('2026-12-18') };
  const suspensions = [
    { startAt: date('2026-12-11'), endAt: date('2026-12-16') },
    { startAt: date('2026-12-14'), endAt: date('2026-12-18') },
    { startAt: date('2026-12-17'), endAt: date('2026-12-18') },
  ];
  const result = administrativeBalance({ ...values, suspensions });
  assert.deepEqual(result, administrativeBalance({
    ...values, suspensions: [{ startAt: suspensions[0].startAt, endAt: values.observedAt }],
  }));
  assert.equal(result.remaining, 11);
  assert.equal(result.suspended, false);
  assert.equal(iso(result.projectedDeadline), '2027-01-04');
  const nextDay = administrativeBalance({ ...values, suspensions, observedAt: date('2026-12-21') });
  assert.equal(nextDay.remaining, 10);
  assert.deepEqual(nextDay.projectedDeadline, result.projectedDeadline);
});
