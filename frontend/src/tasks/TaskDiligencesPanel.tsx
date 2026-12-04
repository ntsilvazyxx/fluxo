import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext.tsx';

type Attachment = { attachment: { id: string; originalName: string; deletedAt: string | null } };
type Diligence = {
  id: string; ordinal: number | null; current: boolean; status: string; recipientName: string;
  dueAt: string | null; overdue: boolean; receivedAt: string | null; days: number; unit: string;
  events: { id: string; kind: string; details: string; officialReference: string | null; occurredAt: string;
    actor: { name: string }; attachments: Attachment[] }[];
};
type View = {
  applicable: boolean; items: Diligence[]; canDraft?: boolean; canWork?: boolean; canManage?: boolean;
  recipients?: { id: string; name: string }[];
  max?: number; used?: number; version?: number; originalDeadlineAt?: string; validityEndsAt?: string;
  validity?: { manifestationDeadline: string; risk: boolean; expired: boolean };
  balance?: { remaining: number; suspended: boolean; projectedDeadline: string | null };
};
type Edit = { id?: string; kind: string };
const date = (value: string) => new Date(value).toLocaleString('pt-BR');
const labels: Record<string, string> = {
  DRAFT: 'Rascunho', SENT: 'Enviada', WAITING_RESPONSE: 'Aguardando resposta', RESPONSE_RECORDED: 'Resposta registrada',
  CLOSED_MET: 'Encerrada com atendimento', CLOSED_UNMET: 'Encerrada sem atendimento', CANCELLED: 'Cancelada',
  SEND: 'Registrar envio oficial', RECEIVE: 'Registrar recebimento', RESPOND: 'Registrar resposta',
  CLOSE_MET: 'Encerrar com atendimento', CLOSE_UNMET: 'Encerrar sem atendimento', CANCEL: 'Cancelar diligência',
  DRAFTED: 'Rascunho criado',
};

function actions(item: Diligence, data: View) {
  if (!item.current || !data.canWork) return [];
  const options: string[] = [];
  if (item.status === 'DRAFT' && data.canManage) options.push('SEND');
  if (item.status === 'SENT') options.push('RECEIVE');
  if (['SENT','WAITING_RESPONSE'].includes(item.status)) options.push('RESPOND');
  if (data.canManage && item.status === 'RESPONSE_RECORDED') options.push('CLOSE_MET');
  if (data.canManage && (item.overdue || item.status === 'RESPONSE_RECORDED')) options.push('CLOSE_UNMET');
  if (data.canManage && ['DRAFT','SENT','WAITING_RESPONSE','RESPONSE_RECORDED'].includes(item.status)) options.push('CANCEL');
  return options;
}

export function TaskDiligencesPanel({ taskId, version }: { taskId: string; version: number }) {
  const { request, upload } = useAuth();
  const [data, setData] = useState<View>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<Edit>();
  const [recipientType, setRecipientType] = useState('EXTERNAL');
  const path = '/tasks/' + taskId + '/diligences';

  const read = useCallback(async () => {
    const response = await request(path);
    const body = await response.json();
    if (!response.ok || !Array.isArray(body.data?.items)) throw new Error();
    return body.data as View;
  }, [request, path]);
  useEffect(() => {
    let active = true;
    void read().then((value) => { if (active) setData(value); }).catch(() => {
      if (active) setError('Não foi possível consultar as diligências.');
    });
    return () => { active = false; };
  }, [read, version]);

  async function write(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit || !data || busy) return;
    setBusy(true); setError('');
    const fields = new FormData(event.currentTarget);
    const stagedIds: string[] = [];
    let saved = false;
    try {
      for (const file of fields.getAll('files')) {
        if (!(file instanceof File) || !file.size) continue;
        if (stagedIds.length === 30) throw new Error('Selecione até 30 anexos.');
        const form = new FormData();
        form.set('attachment', file);
        const response = await upload('/task-uploads/staged', form, { headers: { 'idempotency-key': crypto.randomUUID() } });
        const body = await response.json() as { data?: { id: string }; error?: { message?: string } };
        if (!response.ok || !body.data?.id) throw new Error(body.error?.message ?? 'O anexo não pôde ser enviado.');
        stagedIds.push(body.data.id);
      }
      const received = String(fields.get('occurredAt') ?? '');
      const recipientId = String(fields.get('recipientId') ?? '');
      const chosen = data.recipients?.find((entry) => entry.id === recipientId);
      const response = await request(edit.id ? path + '/' + edit.id + '/events' : path, {
        method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
        body: JSON.stringify({
          expectedVersion: data.version, details: fields.get('details'), stagedIds,
          ...(edit.id ? { kind: edit.kind, officialReference: fields.get('officialReference') || undefined,
            occurredAt: received ? new Date(received).toISOString() : undefined } : {
            recipientType, ...(recipientType === 'INTERNAL' && { recipientId }),
            recipientName: chosen?.name ?? fields.get('recipientName'),
            recipientEmail: fields.get('recipientEmail') || undefined,
          }),
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? 'O evento não pôde ser registrado.');
      saved = true;
      setEdit(undefined);
      setData(await read());
    } catch (cause) {
      if (!saved) await Promise.allSettled(stagedIds.map((id) => request('/task-uploads/staged/' + id, { method: 'DELETE' })));
      setError(cause instanceof Error ? cause.message : 'O evento não pôde ser registrado.');
    } finally { setBusy(false); }
  }

  async function download(file: Attachment['attachment']) {
    try {
      const response = await request('/task-uploads/' + file.id + '/content');
      if (!response.ok) throw new Error();
      const href = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = href; link.download = file.originalName; link.click();
      window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch { setError('O anexo não pode ser baixado.'); }
  }

  if (!data?.applicable && !error) return null;
  return <section aria-label="Diligências" className="space-y-3 rounded-xl border border-border bg-white p-4 text-sm">
    <h3 className="font-bold">Diligências</h3>
    {error && <p role="alert" className="text-danger">{error}</p>}
    {data?.applicable && <>
      <p>Utilizadas: {data.used} de {data.max}</p>
      {data.originalDeadlineAt && <p>Vencimento original: {date(data.originalDeadlineAt)}</p>}
      {data.validityEndsAt && <p>Fim da vigência: {date(data.validityEndsAt)}</p>}
      {data.validity && <p className={data.validity.risk ? 'text-amber-800' : undefined}>
        Limite de manifestação: {date(data.validity.manifestationDeadline)}
        {data.validity.risk && (data.validity.expired ? ' · Limite vencido' : ' · Risco de vigência')}
      </p>}
      {data.balance && <p>{data.balance.suspended ? 'Prazo de análise suspenso' : 'Prazo de análise ativo'} · Saldo {data.balance.remaining}
        {data.balance.projectedDeadline && ' · Vencimento ' + date(data.balance.projectedDeadline)}</p>}
      {data.items.length === 0 && <p>Nenhuma diligência registrada.</p>}
      {data.canDraft && !edit && <button className="action-secondary" type="button" onClick={() => setEdit({ kind: 'DRAFTED' })}>Abrir diligência</button>}
      {data.items.map((item) => <article key={item.id} className="space-y-2 rounded-lg border border-border p-3">
        <p className="font-semibold">{item.ordinal ? 'Diligência ' + item.ordinal : 'Diligência'} · {labels[item.status]}</p>
        <p>Destinatário: {item.recipientName}</p>
        <p>Prazo concedido: {item.days} {item.unit === 'BUSINESS_DAYS' ? 'dias úteis' : 'dias corridos'}</p>
        {item.dueAt && <p>Vencimento: {date(item.dueAt)}</p>}
        {item.overdue && <p className="text-amber-800">Diligência vencida · Encerramento pendente</p>}
        {item.receivedAt && <p>Recebida em {date(item.receivedAt)}</p>}
        <ol className="space-y-2">{item.events.map((entry) => <li key={entry.id} className="border-l border-border pl-3">
          <p>{labels[entry.kind]} · {entry.actor.name} · {date(entry.occurredAt)}</p>
          <p className="whitespace-pre-wrap break-words">{entry.details}</p>
          {entry.officialReference && <p className="break-words">Referência: {entry.officialReference}</p>}
          {entry.attachments.filter(({ attachment }) => !attachment.deletedAt).map(({ attachment }) =>
            <button className="block break-all text-brand-700 underline" key={attachment.id} type="button" onClick={() => void download(attachment)}>{attachment.originalName}</button>)}
        </li>)}</ol>
        {!edit && <div className="flex flex-wrap gap-2">{actions(item,data).map((kind) =>
          <button key={kind} className="action-secondary" type="button" onClick={() => setEdit({ id: item.id, kind })}>{labels[kind]}</button>)}</div>}
      </article>)}
      {edit && <form className="space-y-2 rounded-lg border border-border p-3" onSubmit={write}>
        <p className="font-bold">{labels[edit.kind]}</p>
        {!edit.id && <>
          <label className="block">Tipo de destinatário<select className="field" value={recipientType} onChange={(event) => setRecipientType(event.target.value)}>
            <option value="EXTERNAL">Externo</option><option value="INTERNAL">Interno</option>
          </select></label>
          {recipientType === 'INTERNAL' ? <label className="block">Destinatário<select className="field" name="recipientId" required>
            <option value="">Selecione</option>{data.recipients?.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select></label> : <label className="block">Nome do destinatário<input name="recipientName" className="field" required minLength={3} /></label>}
          <label className="block">E-mail de referência<input name="recipientEmail" className="field" type="email" /></label>
        </>}
        {edit.id && <>
          <label className="block">Referência oficial<input name="officialReference" className="field" required={['SEND','RESPOND'].includes(edit.kind)} maxLength={255} /></label>
          {data.canManage && <label className="block">Data efetiva<input type="datetime-local" className="field" name="occurredAt" /></label>}
        </>}
        <label className="block">Motivo e descrição<textarea name="details" className="field" required minLength={5} maxLength={10000} /></label>
        <label className="block">Anexos<input name="files" className="field" type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx" /></label>
        <div className="flex flex-wrap gap-2">
          <button className="action-primary" disabled={busy} type="submit">{busy ? 'Registrando…' : 'Confirmar evento'}</button>
          <button className="action-secondary" disabled={busy} type="button" onClick={() => setEdit(undefined)}>Voltar</button>
        </div>
      </form>}
    </>}
  </section>;
}
