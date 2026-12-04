import { AppError } from '../../shared/errors/app-error.js';

export const DECISIONS = ['APPROVED', 'DENIED', 'NEEDS_COMPLEMENT'];
export const isAuthority = (actor, managesTeam) =>
  actor.roleCode === 'SECRETARY' || (actor.roleCode === 'MANAGER' && managesTeam);

export function assertDeliberationTransition(current, action) {
  const permitted = {
    PENDING: DECISIONS,
    NEEDS_COMPLEMENT: ['RESUBMITTED'],
  };
  if (!permitted[current]?.includes(action)) {
    throw new AppError(409, 'DELIBERATION_STATE_CONFLICT', 'A deliberação já mudou de estado. Atualize a tarefa.');
  }
  return action === 'RESUBMITTED' ? 'PENDING' : action;
}
