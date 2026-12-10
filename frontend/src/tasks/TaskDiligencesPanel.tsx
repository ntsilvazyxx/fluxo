import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext.tsx';

type Attachment = { attachment: { id: string; originalName: string; deletedAt: string | null } };
type Diligence = {
  id: string; ordinal: number | null; current: boolean; status: string;
  recipientType?: string; canRecordReceipt?: boolean; recipientName: string; recipientEmail?: string | null;
  dueAt: string | null; overdue: boolean; receivedAt: string | null; days: number; unit: string;
  events: { id: string; kind: string; details: string; officialReference: string | null; occurredAt: string;
    actor: { name: string }; attachments: Attachment[] }[];
};
type RuleStep = { position: number; days: number; unit: string };
type AvailableRuleSet = {
  id: string; code: string; name: string; version: number; maxDiligences: number;
  suspendOnDispatch: boolean; timeoutPolicy: string; isDefault: boolean; steps: RuleStep[];
};
type View = {
  applicable: boolean; items: Diligence[]; canDraft?: boolean; canSend?: boolean; canWork?: boolean; canManage?: boolean;
  recipients?: { id: string; name: string }[];
  max?: number; used?: number; version?: number; originalDeadlineAt?: string; validityEndsAt?: string;
  validity?: { manifestationDeadline: string; risk: boolean; expired: boolean };
  balance?: { remaining: number | null; suspended: boolean; projectedDeadline: string | null };
  ruleSet?: {
    id: string | null; name: string; version: number; suspendOnDispatch: boolean;
    timeoutPolicy: string; nextStep: RuleStep | null; lockedToCycle: boolean;
  };
  availableRuleSets?: AvailableRuleSet[];
};
type Edit = { id?: string; kind: string };
type PendingConfirm = {
  recipientType: string;
  recipientId: string;
  recipientName: string;
  recipientEmail: string;
  details: string;
  files: File[];
  ruleSetId: string;
};
const date = (value: string) => new Date(value).toLocaleString('pt-BR');
const statusStyles: Record<string, string> = {
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
  SENT: 'bg-blue-50 text-blue-800 border-blue-200',
  WAITING_RESPONSE: 'bg-amber-50 text-amber-800 border-amber-200',
  RESPONSE_RECORDED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  CLOSED_MET: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  CLOSED_UNMET: 'bg-rose-50 text-rose-800 border-rose-200',
  CANCELLED: 'bg-slate-100 text-slate-500 border-slate-200',
};
const labels: Record<string, string> = {
  DRAFT: 'Rascunho', SENT: 'Enviada', WAITING_RESPONSE: 'Aguardando resposta', RESPONSE_RECORDED: 'Resposta registrada',
  CLOSED_MET: 'Encerrada com atendimento', CLOSED_UNMET: 'Encerrada sem atendimento', CANCELLED: 'Cancelada',
  SEND: 'Enviar diligência', RECEIVE: 'Registrar recebimento', RESPOND: 'Registrar resposta',
  CLOSE_MET: 'Encerrar com atendimento', CLOSE_UNMET: 'Encerrar sem atendimento', CANCEL: 'Cancelar diligência',
  DRAFTED: 'Rascunho criado',
};

function actions(item: Diligence, data: View) {
  if (!item.current || (!data.canWork && !data.canSend)) return [];
  if (!data.canWork) return item.status === 'DRAFT' ? ['SEND'] : [];
  const options: string[] = [];
  if (item.status === 'DRAFT' && data.canManage) options.push('SEND');
  if (item.canRecordReceipt ?? item.recipientType !== 'INTERNAL') {
    if (item.status === 'SENT') options.push('RECEIVE');
    if (['SENT','WAITING_RESPONSE'].includes(item.status)) options.push('RESPOND');
  }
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
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [recipientType, setRecipientType] = useState('EXTERNAL');
  const [selectedRuleSetId, setSelectedRuleSetId] = useState('');
  const path = '/tasks/' + taskId + '/diligences';
  const internalRecipientEvent = ['RECEIVE', 'RESPOND'].includes(edit?.kind ?? '') &&
    data?.items.some((item) => item.id === edit?.id && item.recipientType === 'INTERNAL');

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

  async function submitEvent(payload: {
    editId?: string;
    editKind: string;
    details: string;
    files: File[];
    officialReference?: string;
    occurredAt?: string;
    recipientType?: string;
    recipientId?: string;
    recipientName?: string;
    recipientEmail?: string;
    ruleSetId?: string;
    sendImmediately?: boolean;
  }) {
    if (!data || busy) return;
    setBusy(true); setError('');
    const stagedIds: string[] = [];
    let saved = false;
    try {
      for (const file of payload.files) {
        if (!(file instanceof File) || !file.size) continue;
        if (stagedIds.length === 30) throw new Error('Selecione até 30 anexos.');
        const form = new FormData();
        form.set('attachment', file);
        const response = await upload('/task-uploads/staged', form, { headers: { 'idempotency-key': crypto.randomUUID() } });
        const body = await response.json() as { data?: { id: string }; error?: { message?: string } };
        if (!response.ok || !body.data?.id) throw new Error(body.error?.message ?? 'O anexo não pôde ser enviado.');
        stagedIds.push(body.data.id);
      }
      const response = await request(payload.editId ? path + '/' + payload.editId + '/events' : path, {
        method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
        body: JSON.stringify({
          expectedVersion: data.version, details: payload.details, stagedIds,
          ...(payload.editId ? {
            kind: payload.editKind,
            officialReference: payload.officialReference || undefined,
            occurredAt: payload.occurredAt ? new Date(payload.occurredAt).toISOString() : undefined,
          } : {
            recipientType: payload.recipientType,
            ...(payload.recipientType === 'INTERNAL' && { recipientId: payload.recipientId }),
            recipientName: payload.recipientName,
            recipientEmail: payload.recipientEmail || undefined,
            ...(payload.ruleSetId ? { diligenceRuleSetId: payload.ruleSetId } : {}),
            ...(payload.sendImmediately ? { sendImmediately: true } : {}),
          }),
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? 'O evento não pôde ser registrado.');
      saved = true;
      setPendingConfirm(null);
      setEdit(undefined);
      setData(await read());
    } catch (cause) {
      if (!saved) await Promise.allSettled(stagedIds.map((id) => request('/task-uploads/staged/' + id, { method: 'DELETE' })));
      setError(cause instanceof Error ? cause.message : 'O evento não pôde ser registrado.');
    } finally { setBusy(false); }
  }

  async function write(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit || !data || busy) return;
    const fields = new FormData(event.currentTarget);
    const files = fields.getAll('files').filter((f): f is File => f instanceof File && f.size > 0);
    if (!edit.id) {
      const recipientId = String(fields.get('recipientId') ?? '');
      const chosen = data.recipients?.find((entry) => entry.id === recipientId);
      setPendingConfirm({
        recipientType,
        recipientId,
        recipientName: String(chosen?.name ?? fields.get('recipientName') ?? '').trim(),
        recipientEmail: String(fields.get('recipientEmail') ?? '').trim(),
        details: String(fields.get('details') ?? '').trim(),
        files,
        ruleSetId: !data.ruleSet?.lockedToCycle && selectedRuleSetId ? selectedRuleSetId : '',
      });
      return;
    }
    await submitEvent({
      editId: edit.id,
      editKind: edit.kind,
      details: String(fields.get('details') ?? ''),
      files,
      officialReference: String(fields.get('officialReference') ?? '') || undefined,
      occurredAt: String(fields.get('occurredAt') ?? '') || undefined,
    });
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
  const selectableRules = !data?.ruleSet?.lockedToCycle && (data?.availableRuleSets?.length ?? 0) > 1
    ? (data?.availableRuleSets ?? [])
    : [];
  const chosenRule = selectableRules.find((r) => r.id === selectedRuleSetId)
    ?? selectableRules.find((r) => r.id === data?.ruleSet?.id)
    ?? selectableRules.find((r) => r.isDefault);
  const activeNextOrdinal = (data?.used ?? 0) + 1;
  const activeNextStep = chosenRule
    ? chosenRule.steps.find((s) => s.position === activeNextOrdinal) ?? null
    : data?.ruleSet?.nextStep ?? null;
  const activeMax = chosenRule?.maxDiligences ?? data?.max ?? 0;
  const activeSuspend = chosenRule?.suspendOnDispatch ?? data?.ruleSet?.suspendOnDispatch ?? true;

  return <section aria-label="Diligências" className="space-y-3 rounded-xl border border-border bg-white p-3.5 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-bold">Diligências</h3>
        {data?.applicable && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
            {data.used} de {data.max} no ciclo
          </span>
        )}
        {data?.ruleSet && (
          <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">
            {data.ruleSet.name} (v{data.ruleSet.version})
          </span>
        )}
      </div>
      {data?.canDraft && !edit && (
        <button
          className="action-secondary py-1.5 px-3 text-xs font-semibold"
          type="button"
          onClick={() => {
            setSelectedRuleSetId(data.ruleSet?.id ?? '');
            setEdit({ kind: 'DRAFTED' });
          }}
        >
          Abrir diligência
        </button>
      )}
    </div>
    {error && <p role="alert" className="text-danger">{error}</p>}
    {data?.applicable && <>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {data.balance && (
          <span>
            {data.balance.suspended ? 'Prazo principal suspenso' : 'Prazo principal ativo'}
            {data.balance.remaining !== null ? ` · Saldo: ${data.balance.remaining} dia(s)` : ''}
            {data.balance.projectedDeadline ? ` · Vencimento: ${date(data.balance.projectedDeadline)}` : ''}
          </span>
        )}
        {data.originalDeadlineAt && <span>Vencimento base: {date(data.originalDeadlineAt)}</span>}
        {data.validityEndsAt && <span>Fim da vigência: {date(data.validityEndsAt)}</span>}
        {data.validity && (
          <span className={data.validity.risk ? 'text-amber-800 font-medium' : undefined}>
            Limite de manifestação: {date(data.validity.manifestationDeadline)}
            {data.validity.risk && (data.validity.expired ? ' · Limite vencido' : ' · Risco de vigência')}
          </span>
        )}
      </div>
      {data.items.length === 0 && !edit && <p className="text-xs text-muted">Nenhuma diligência registrada.</p>}
      {data.items.map((item) => <article key={item.id} className="space-y-2.5 rounded-lg border border-border bg-slate-50/40 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-bold text-slate-900">{item.ordinal ? 'Diligência ' + item.ordinal : 'Diligência'}</p>
          <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusStyles[item.status] ?? 'bg-slate-100 text-slate-700 border-slate-200'}`}>
            {labels[item.status] ?? item.status}
          </span>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-medium text-indigo-900">
            <span className="font-semibold text-indigo-700">Destinatário:</span> {item.recipientName}
            {item.recipientType && <span className="ml-1 rounded bg-indigo-100 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-800">{item.recipientType === 'INTERNAL' ? 'Interno' : 'Externo'}</span>}
          </span>
          <span className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 font-medium text-sky-900">
            <span className="font-semibold text-sky-700">Prazo concedido:</span> {item.days} {item.unit === 'BUSINESS_DAYS' ? 'dias úteis' : 'dias corridos'}
          </span>
          {item.dueAt && (
            <span className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-medium ${item.overdue ? 'border-rose-200 bg-rose-50 text-rose-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
              <span className="font-semibold">Vencimento:</span> {date(item.dueAt)}
            </span>
          )}
          {item.recipientEmail && (
            <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-slate-700">
              <span className="font-semibold">E-mail:</span> {item.recipientEmail}
            </span>
          )}
        </div>
        {item.overdue && <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">Diligência vencida · Encerramento pendente</p>}
        {item.receivedAt && <p className="text-xs font-medium text-emerald-800">Recebida em {date(item.receivedAt)}</p>}
        <ol className="space-y-2 pt-1">{item.events.map((entry) => <li key={entry.id} className="border-l-2 border-brand-300 pl-3">
          <p className="text-xs font-semibold text-slate-700">{labels[entry.kind] ?? entry.kind} · {entry.actor.name} · {date(entry.occurredAt)}</p>
          <p className="whitespace-pre-wrap break-words text-slate-800">{entry.details}</p>
          {entry.officialReference && <p className="break-words text-xs text-slate-600">Referência: {entry.officialReference}</p>}
          {entry.attachments.filter(({ attachment }) => !attachment.deletedAt).map(({ attachment }) =>
            <button className="block break-all text-xs text-brand-700 underline" key={attachment.id} type="button" onClick={() => void download(attachment)}>{attachment.originalName}</button>)}
        </li>)}</ol>
        {!edit && <div className="flex flex-wrap gap-2">{actions(item,data).map((kind) =>
          <button key={kind} className="action-secondary" type="button" onClick={() => setEdit({ id: item.id, kind })}>{labels[kind]}</button>)}</div>}
      </article>)}
      {edit && <form className="space-y-2.5 rounded-lg border border-border bg-slate-50/50 p-3" onSubmit={write}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-bold">
            {edit.id
              ? labels[edit.kind]
              : `Abrir Diligência ${activeNextOrdinal} de ${activeMax}`}
          </p>
          {!edit.id && activeNextStep && (
            <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700">
              Prazo automático: {activeNextStep.days} {activeNextStep.unit === 'BUSINESS_DAYS' ? 'dias úteis' : 'dias corridos'}
            </span>
          )}
        </div>
        {!edit.id && activeSuspend && (
          <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 border border-amber-200/80">
            O prazo principal será suspenso automaticamente durante a diligência.
          </p>
        )}
        {!edit.id && selectableRules.length > 1 && (
          <label className="block text-xs font-semibold">
            Regra de diligência
            <select
              className="field mt-1 text-xs"
              value={selectedRuleSetId || chosenRule?.id || ''}
              onChange={(event) => setSelectedRuleSetId(event.target.value)}
            >
              {selectableRules.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} (v{r.version}) · {r.maxDiligences}x
                </option>
              ))}
            </select>
          </label>
        )}
        {!edit.id && <div className="grid gap-2.5 sm:grid-cols-2">
          <label className="block text-xs font-semibold">Tipo de destinatário<select className="field mt-1" value={recipientType} onChange={(event) => setRecipientType(event.target.value)}>
            <option value="EXTERNAL">Externo</option><option value="INTERNAL">Interno</option>
          </select></label>
          {recipientType === 'INTERNAL' ? <label className="block text-xs font-semibold">Destinatário<select className="field mt-1" name="recipientId" required>
            <option value="">Selecione</option>{data.recipients?.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select></label> : <label className="block text-xs font-semibold">Nome do destinatário<input name="recipientName" className="field mt-1" required minLength={3} /></label>}
          <label className="block text-xs font-semibold sm:col-span-2">E-mail de referência<input name="recipientEmail" className="field mt-1" type="email" /></label>
        </div>}
        {edit.id && <>
          <label className="block">Referência oficial<input name="officialReference" className="field" required={edit.kind === 'RESPOND'} maxLength={255} /></label>
          {data.canManage && !internalRecipientEvent && <label className="block">Data efetiva<input type="datetime-local" className="field" name="occurredAt" /></label>}
        </>}
        <label className="block">Motivo e descrição<textarea name="details" className="field" required minLength={5} maxLength={10000} /></label>
        {!(internalRecipientEvent && edit.kind === 'RECEIVE') && <label className="block">Anexos<input name="files" className="field" type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx" /></label>}
        <div className="flex flex-wrap gap-2">
          <button className="action-primary" disabled={busy} type="submit">{busy ? 'Registrando…' : (edit.id ? 'Confirmar evento' : 'Enviar diligência')}</button>
          <button className="action-secondary" disabled={busy} type="button" onClick={() => { setPendingConfirm(null); setEdit(undefined); }}>Voltar</button>
        </div>
      </form>}
      {pendingConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-labelledby="diligence-confirm-title">
          <div className="w-full max-w-md space-y-3 rounded-xl border border-border bg-white p-5 shadow-xl">
            <h4 id="diligence-confirm-title" className="text-base font-bold text-slate-900">
              Confirmar abertura e envio da diligência
            </h4>
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="flex flex-wrap gap-1.5">
                <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-900">
                  Destinatário: {pendingConfirm.recipientName} ({pendingConfirm.recipientType === 'INTERNAL' ? 'Interno' : 'Externo'})
                </span>
                {activeNextStep && (
                  <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 font-semibold text-sky-900">
                    Prazo: {activeNextStep.days} {activeNextStep.unit === 'BUSINESS_DAYS' ? 'dias úteis' : 'dias corridos'}
                  </span>
                )}
              </div>
              {pendingConfirm.recipientEmail && (
                <p className="text-slate-700"><strong>E-mail:</strong> {pendingConfirm.recipientEmail}</p>
              )}
              <p className="whitespace-pre-wrap break-words text-slate-800">
                <strong>Motivo e descrição:</strong> {pendingConfirm.details}
              </p>
              {pendingConfirm.files.length > 0 && (
                <p className="text-slate-700">
                  <strong>Anexos ({pendingConfirm.files.length}):</strong> {pendingConfirm.files.map((f) => f.name).join(', ')}
                </p>
              )}
            </div>
            {activeSuspend && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Ao confirmar, a diligência será enviada imediatamente e o prazo principal da tarefa será suspenso automaticamente.
              </p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                className="action-secondary"
                disabled={busy}
                onClick={() => setPendingConfirm(null)}
              >
                Voltar
              </button>
              <button
                type="button"
                className="action-primary"
                disabled={busy}
                onClick={() => void submitEvent({
                  editKind: 'SEND',
                  details: pendingConfirm.details,
                  files: pendingConfirm.files,
                  recipientType: pendingConfirm.recipientType,
                  recipientId: pendingConfirm.recipientId,
                  recipientName: pendingConfirm.recipientName,
                  recipientEmail: pendingConfirm.recipientEmail,
                  ruleSetId: pendingConfirm.ruleSetId,
                  sendImmediately: true,
                })}
              >
                {busy ? 'Enviando…' : 'Confirmar e enviar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>}
  </section>;
}
