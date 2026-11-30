import type { EndReason } from './session-coordination';

export function SessionNotice({ reason, warning, busy, failed, onContinue }: {
  reason: EndReason | null;
  warning: 'idle' | 'absolute' | null;
  busy: boolean;
  failed: boolean;
  onContinue: () => void;
}) {
  if (!reason && !warning) return null;
  const message = reason === 'idle' ? 'Sessão encerrada por inatividade. Entre novamente.'
    : reason === 'absolute' ? 'Sua sessão atingiu a duração máxima. Entre novamente.'
    : reason === 'ended' ? 'Sua sessão foi encerrada. Entre novamente.'
    : warning === 'absolute' ? 'Sua sessão está perto da duração máxima. Salve seu trabalho e entre novamente quando ela terminar.'
    : 'Sua sessão está perto de expirar por inatividade.';
  return <section aria-label="Aviso de sessão" className="fixed inset-x-4 bottom-4 z-[100] ml-auto max-w-md rounded-xl border border-slate-300 bg-white p-4 text-slate-900 shadow-panel">
    <p role="status" className="text-sm font-medium">{message}</p>
    {!reason && warning === 'idle' && (
      <button type="button" data-session-continue disabled={busy} onClick={onContinue} className="action-primary mt-3">
        {busy ? 'Confirmando…' : 'Continuar sessão'}
      </button>
    )}
    {failed && !reason && <p role="alert" className="mt-2 text-sm text-danger">Não foi possível confirmar a atividade. Tente novamente antes do encerramento.</p>}
  </section>;
}
