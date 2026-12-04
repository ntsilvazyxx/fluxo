import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext.tsx';

type Leave = {
  id: string; type: string; reference: string; reason: string; startAt: string;
  plannedReturnAt: string; returnedAt: string | null;
};
type Manifestation = {
  id: string; reference: string; description: string; occurredAt: string;
};

export function TaskAdministrativeOperationsPanel({ taskId, version }: { taskId: string; version: number }) {
  const { request, user } = useAuth();
  const [leaves, setLeaves] = useState<Leave[]>([]);
  const [manifestations, setManifestations] = useState<Manifestation[]>([]);
  const [mode, setMode] = useState<'leave' | 'return' | 'manifestation' | undefined>();
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const canManage = ['SECRETARY', 'MANAGER'].includes(user.role.code);

  const read = useCallback(async () => {
    const [leaveResponse, manifestationResponse] = await Promise.all([
      request(`/tasks/${taskId}/administrative-leaves`),
      request(`/tasks/${taskId}/administrative-manifestations`),
    ]);
    const [leaveBody, manifestationBody] = await Promise.all([leaveResponse.json(), manifestationResponse.json()]);
    if (leaveResponse.ok) setLeaves(Array.from(leaveBody.data?.items ?? []) as Leave[]);
    if (manifestationResponse.ok) setManifestations(Array.from(manifestationBody.data?.items ?? []) as Manifestation[]);
  }, [request, taskId]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => read()).catch(() => {
      if (active) setError('Não foi possível consultar operações administrativas.');
    });
    return () => { active = false; };
  }, [read, version]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mode || busy) return;
    setBusy(true);
    setError('');
    const fields = new FormData(event.currentTarget);
    try {
      const isLeave = mode === 'leave';
      const isReturn = mode === 'return';
      const path = isReturn
        ? `/tasks/${taskId}/administrative-leaves/${selected}/return`
        : isLeave
          ? `/tasks/${taskId}/administrative-leaves`
          : `/tasks/${taskId}/administrative-manifestations`;
      const body = isLeave ? {
        expectedVersion: version,
        type: fields.get('type'),
        reference: fields.get('reference'),
        reason: fields.get('reason'),
        startAt: new Date(String(fields.get('startAt'))).toISOString(),
        plannedReturnAt: new Date(String(fields.get('plannedReturnAt'))).toISOString(),
      } : isReturn ? {
        expectedVersion: version,
        returnReason: fields.get('reason'),
        returnedAt: new Date(String(fields.get('returnedAt'))).toISOString(),
      } : {
        expectedVersion: version,
        reference: fields.get('reference'),
        description: fields.get('reason'),
        occurredAt: new Date(String(fields.get('occurredAt'))).toISOString(),
      };
      const response = await request(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? 'Não foi possível registrar a operação.');
      setMode(undefined);
      await read();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível registrar a operação.');
    } finally {
      setBusy(false);
    }
  }

  if (!canManage) return null;
  return <section aria-label="Operações administrativas" className="space-y-3 rounded-xl border border-border bg-white p-4 text-sm">
    <h3 className="font-bold">Afastamentos e manifestação</h3>
    {error && <p role="alert" className="text-danger">{error}</p>}
    {leaves.length > 0 && <ul className="space-y-2">{leaves.map((leave) => <li key={leave.id} className="rounded-lg border border-border p-3">
      <p className="font-semibold">{leave.type} · {leave.reference}</p>
      <p>{new Date(leave.startAt).toLocaleString('pt-BR')} — {leave.returnedAt ? new Date(leave.returnedAt).toLocaleString('pt-BR') : `previsão ${new Date(leave.plannedReturnAt).toLocaleString('pt-BR')}`}</p>
      <p className="whitespace-pre-wrap">{leave.reason}</p>
    </li>)}</ul>}
    {manifestations.length > 0 && <ul className="space-y-2">{manifestations.map((item) => <li key={item.id} className="rounded-lg border border-border p-3">
      <p className="font-semibold">Manifestação · {item.reference}</p>
      <p>{new Date(item.occurredAt).toLocaleString('pt-BR')}</p><p>{item.description}</p>
    </li>)}</ul>}
    {!mode && <div className="flex flex-wrap gap-2">
      <button type="button" className="action-secondary" onClick={() => setMode('leave')}>Registrar afastamento</button>
      {leaves.some((leave) => !leave.returnedAt) && <button type="button" className="action-secondary" onClick={() => {
        setSelected(leaves.find((leave) => !leave.returnedAt)?.id ?? '');
        setMode('return');
      }}>Registrar retorno</button>}
      <button type="button" className="action-secondary" onClick={() => setMode('manifestation')}>Registrar manifestação</button>
    </div>}
    {mode && <form className="space-y-2 rounded-lg border border-border p-3" onSubmit={submit}>
      {mode === 'leave' && <>
        <label className="block">Tipo<select name="type" className="field" required>
          <option value="VACATION">Férias</option><option value="PRIZE_LEAVE">Licença-prêmio</option>
          <option value="HEALTH">Afastamento por saúde</option><option value="ADMINISTRATIVE">Afastamento administrativo</option>
        </select></label>
        <label className="block">Referência administrativa<input name="reference" className="field" required maxLength={255} /></label>
        <label className="block">Início<input name="startAt" type="datetime-local" className="field" required /></label>
        <label className="block">Previsão de retorno<input name="plannedReturnAt" type="datetime-local" className="field" required /></label>
        <label className="block">Justificativa<textarea name="reason" className="field" required minLength={5} maxLength={4000} /></label>
      </>}
      {mode === 'return' && <>
        <label className="block">Retorno efetivo<input name="returnedAt" type="datetime-local" className="field" required /></label>
        <label className="block">Justificativa do registro<textarea name="reason" className="field" required minLength={5} maxLength={4000} /></label>
      </>}
      {mode === 'manifestation' && <>
        <label className="block">Referência oficial<input name="reference" className="field" required maxLength={255} /></label>
        <label className="block">Data efetiva<input name="occurredAt" type="datetime-local" className="field" required /></label>
        <label className="block">Descrição<textarea name="reason" className="field" required minLength={5} maxLength={4000} /></label>
      </>}
      <div className="flex gap-2">
        <button type="submit" className="action-primary" disabled={busy}>{busy ? 'Registrando…' : 'Confirmar'}</button>
        <button type="button" className="action-secondary" disabled={busy} onClick={() => setMode(undefined)}>Voltar</button>
      </div>
    </form>}
  </section>;
}
