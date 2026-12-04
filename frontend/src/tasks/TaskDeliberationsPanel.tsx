import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext.tsx';

type Person = { id: string; name: string };
type FileRef = { attachment: { id: string; originalName: string; deletedAt: string | null } };
type Event = { id: string; kind: string; description: string; reason: string; actor: Person; createdAt: string; attachments: FileRef[] };
type Entry = { id: string; status: string; authority: Person; requestedBy: Person; canDecide: boolean; canResubmit: boolean; events: Event[] };
type Data = { available: boolean; canRequest?: boolean; version?: number; authorities: Person[]; items: Entry[] };

const labels: Record<string, string> = {
  REQUESTED: 'Encaminhada',
  PENDING: 'Pendente',
  APPROVED: 'Deferida',
  DENIED: 'Indeferida',
  NEEDS_COMPLEMENT: 'Complementação solicitada',
  RESUBMITTED: 'Reencaminhada',
};
const decisions = [['APPROVED', 'Deferir'], ['DENIED', 'Indeferir'], ['NEEDS_COMPLEMENT', 'Solicitar complementação']];

export function TaskDeliberationsPanel({ taskId, version }: { taskId: string; version: number }) {
  const { request, upload } = useAuth();
  const path = '/tasks/' + taskId + '/deliberations';
  const [data, setData] = useState<Data>();
  const [edit, setEdit] = useState<{ kind: 'request' | 'decision' | 'resubmit'; id?: string }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const read = useCallback(async () => {
    const response = await request(path);
    const body = await response.json();
    if (!response.ok) throw new Error(body.error?.message ?? 'Não foi possível consultar as deliberações.');
    if (!Array.isArray(body.data?.items)) throw new Error('Resposta de deliberações inválida.');
    return body.data as Data;
  }, [path, request]);

  useEffect(() => {
    let current = true;
    void read().then((result) => { if (current) setData(result); })
      .catch(() => { if (current) setError('Não foi possível consultar as deliberações.'); });
    return () => { current = false; };
  }, [read, version]);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit || busy || data?.version === undefined) return;
    const fields = new FormData(event.currentTarget);
    const files = fields.getAll('files').filter((file): file is File => file instanceof File && file.size > 0);
    if (files.length > 30) { setError('Selecione até 30 anexos.'); return; }
    const stagedIds: string[] = [];
    setBusy(true);
    setError('');
    let saved = false;
    try {
      for (const file of files) {
        const form = new FormData();
        form.set('attachment', file);
        const response = await upload('/task-uploads/staged', form, { headers: { 'idempotency-key': crypto.randomUUID() } });
        const body = await response.json() as { data?: { id: string }; error?: { message?: string } };
        if (!response.ok || !body.data?.id) throw new Error(body.error?.message ?? 'Falha no envio do anexo.');
        stagedIds.push(body.data.id);
      }
      const target = edit.kind === 'request' ? path : path + '/' + edit.id + '/' + edit.kind;
      const response = await request(target, {
        method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
        body: JSON.stringify({
          expectedVersion: data.version, reason: fields.get('reason'), stagedIds,
          ...(edit.kind === 'decision' ? { decision: fields.get('decision') } : { description: fields.get('description') }),
          ...(edit.kind === 'request' ? { authorityId: fields.get('authority') } : {}),
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? 'Falha ao registrar deliberação.');
      saved = true;
      setEdit(undefined);
      setData(await read());
    } catch (cause) {
      if (!saved) await Promise.allSettled(stagedIds.map((id) => request('/task-uploads/staged/' + id, { method: 'DELETE' })));
      setError(cause instanceof Error ? cause.message : 'Falha ao registrar deliberação.');
    } finally { setBusy(false); }
  }

  async function download(file: FileRef['attachment']) {
    try {
      const response = await request('/task-uploads/' + file.id + '/content');
      if (!response.ok) throw new Error();
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = file.originalName;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError('Não foi possível baixar o anexo.'); }
  }

  if (data?.available === false) return null;

  return <section aria-label="Deliberações" className="space-y-3 rounded-xl border border-border bg-white p-4">
    <h3 className="text-sm font-bold">Deliberações</h3>
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    {!data && !error && <p role="status" className="text-sm text-muted">Carregando deliberações…</p>}
    {data?.items.length === 0 && <p className="text-sm text-muted">Nenhuma deliberação registrada.</p>}
    {data?.canRequest && !edit && <button type="button" disabled={!data.authorities.length} className="action-secondary" onClick={() => setEdit({ kind: 'request' })}>Encaminhar para deliberação</button>}
    {data?.canRequest && !data.authorities.length && <p className="text-sm text-muted">Nenhuma autoridade disponível para esta equipe.</p>}
    {data?.items.map((item) => <article key={item.id} className="space-y-2 rounded-lg border border-border p-3 text-sm">
      <p className="font-semibold">{labels[item.status]} · {item.authority.name}</p>
      <p>Solicitação de {item.requestedBy.name}</p>
      <ol className="space-y-2">
        {item.events.map((entry) => <li key={entry.id} className="border-l border-border pl-3">
          <p className="text-xs text-muted">{labels[entry.kind]} · {entry.actor.name} · {new Date(entry.createdAt).toLocaleString('pt-BR')}</p>
          {entry.description && <p className="whitespace-pre-wrap break-words">{entry.description}</p>}
          <p className="whitespace-pre-wrap break-words">{entry.reason}</p>
          {entry.attachments.filter(({ attachment }) => !attachment.deletedAt).map(({ attachment }) => (
            <button key={attachment.id} type="button" className="block break-all text-brand-700 underline" onClick={() => void download(attachment)}>{attachment.originalName}</button>
          ))}
        </li>)}
      </ol>
      {!edit && item.canDecide && <button type="button" className="action-secondary" onClick={() => setEdit({ kind: 'decision', id: item.id })}>Registrar decisão</button>}
      {!edit && item.canResubmit && <button type="button" className="action-secondary" onClick={() => setEdit({ kind: 'resubmit', id: item.id })}>Reencaminhar complementação</button>}
    </article>)}
    {edit && <form onSubmit={send} className="space-y-2 rounded-lg border border-border p-3 text-sm">
      {edit.kind === 'request' && <label className="block">Autoridade<select name="authority" className="field" required defaultValue="">
        <option value="">Selecione</option>
        {data?.authorities.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>}
      {edit.kind === 'decision' ? <label className="block">Decisão<select className="field" name="decision" required defaultValue="">
        <option value="">Selecione</option>
        {decisions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label> : <label className="block">Descrição<textarea className="field" name="description" required minLength={3} maxLength={10000} /></label>}
      <label className="block">{edit.kind === 'decision' ? 'Fundamentação' : 'Justificativa'}<textarea className="field" name="reason" required minLength={3} maxLength={10000} /></label>
      <label className="block">Anexos<input className="field" name="files" type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx" /></label>
      <div className="flex flex-wrap gap-2">
        <button className="action-primary" type="submit" disabled={busy}>{busy ? 'Registrando…' : 'Confirmar registro'}</button>
        <button className="action-secondary" type="button" disabled={busy} onClick={() => setEdit(undefined)}>Cancelar</button>
      </div>
    </form>}
  </section>;
}
