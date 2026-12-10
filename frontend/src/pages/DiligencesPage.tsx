import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.tsx';

type Entry = { id: string; taskId: string; status: string; ordinal: number | null; dueAt: string | null; cycle: { title: string }; task: { team: { name: string } } };
type Received = {
  id: string; taskId: string; ordinal: number; status: string; dueAt: string; sentAt: string;
  version: number; team: string; sender: string | null; days: number; unit: string;
  description: string | null; draftDescription: string | null; officialReference: string | null;
  canReceive: boolean; canRespond: boolean;
  attachments: { id: string; originalName: string }[];
};
type Result = { available: boolean; total: number; items: Entry[] };
const categories = [
  ['', 'Todas'], ['open', 'Em aberto'], ['overdue', 'Vencidas'], ['response', 'Respostas registradas'], ['pendingClose', 'Encerramentos pendentes'],
];
const states: Record<string,string> = {
  DRAFT: 'Rascunho', SENT: 'Enviada', WAITING_RESPONSE: 'Aguardando resposta', RESPONSE_RECORDED: 'Resposta registrada',
  CLOSED_MET: 'Encerrada com atendimento', CLOSED_UNMET: 'Encerrada sem atendimento', CANCELLED: 'Cancelada',
};

export function DiligencesPage() {
  const { request, upload, user } = useAuth();
  const canViewOverview = ['ADMIN_MASTER', 'SECRETARY', 'MANAGER'].includes(user?.role?.code ?? '');
  const [search] = useSearchParams();
  const selected = search.get('recebida');
  const [responding, setResponding] = useState<string>();
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [inbox, setInbox] = useState<Received[]>([]);
  const [receiptError, setReceiptError] = useState('');
  const [receiving, setReceiving] = useState<string>();
  const [loaded, setLoaded] = useState<{ key: string; data?: Result }>();
  const query = new URLSearchParams({ page: String(page), ...(filter && { filter }) }).toString();
  useEffect(() => {
    if (!canViewOverview) return;
    let active = true;
    void request('/tasks/diligences/overview?' + query).then(async (response) => {
      if (!response.ok) throw new Error();
      const data = (await response.json()).data;
      if (active) setLoaded({ key: query, data });
    }).catch(() => { if (active) setLoaded({ key: query }); });
    return () => { active = false; };
  }, [request, query, canViewOverview]);
  useEffect(() => {
    let active = true;
    void request('/tasks/diligences/inbox').then(async (response) => {
      if (!response.ok) throw new Error();
      const body = await response.json();
      if (active) setInbox((items) => [...body.data.items, ...items.filter((item) => !body.data.items.some((row: Received) => row.id === item.id))]);
    }).catch(() => { if (active) setReceiptError('Não foi possível consultar diligências destinadas a você.'); });
    return () => { active = false; };
  }, [request]);
  useEffect(() => {
    if (!selected) return;
    let active = true;
    void request('/tasks/diligences/inbox/' + encodeURIComponent(selected)).then(async (response) => {
      if (!response.ok) throw new Error();
      const { data } = await response.json();
      if (active) setInbox((items) => [data, ...items.filter((item) => item.id !== data.id)]);
    }).catch(() => { if (active) setReceiptError('Diligência indisponível para esta conta.'); });
    return () => { active = false; };
  }, [request, selected]);
  async function sendEvent(item: Received, form?: HTMLFormElement) {
    setReceiving(item.id);
    setReceiptError('');
    const stagedIds: string[] = [];
    try {
      const values = form ? new FormData(form) : null;
      const attachmentInput = form?.elements.namedItem('attachments');
      const files = attachmentInput instanceof HTMLInputElement ? Array.from(attachmentInput.files ?? []) : [];
      if (files.length > 30) throw new Error('Selecione até 30 anexos.');
      for (const file of files) {
        const payload = new FormData();
        payload.set('attachment', file);
        const response = await upload('/tasks/diligences/inbox/' + item.id + '/staged', payload);
        const data = await response.json() as { data?: { id: string }; error?: { message: string } };
        if (!response.ok || !data.data?.id) throw new Error(data.error?.message ?? 'Falha ao enviar anexo.');
        stagedIds.push(data.data.id);
      }
      const result = await request('/tasks/' + item.taskId + '/diligences/' + item.id + '/events', {
        method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
        body: JSON.stringify({
          kind: values ? 'RESPOND' : 'RECEIVE', expectedVersion: item.version, stagedIds,
          details: values?.get('details') ?? 'Recebimento confirmado pelo destinatário autenticado.',
          ...(values && { officialReference: values.get('reference') }),
        }),
      });
      if (!result.ok) {
        const body = await result.json();
        throw new Error(body.error?.message ?? 'Não foi possível confirmar o recebimento.');
      }
      stagedIds.length = 0;
      setResponding(undefined);
      setInbox((items) => items.map((entry) => entry.id === item.id ? {
        ...entry, status: form ? 'RESPONSE_RECORDED' : 'WAITING_RESPONSE',
        canReceive: false, canRespond: !form,
      } : entry));
      const refreshed = await request('/tasks/diligences/inbox/' + item.id);
      if (refreshed.ok) {
        const { data } = await refreshed.json();
        setInbox((items) => items.map((entry) => entry.id === item.id ? data : entry));
      }
    } catch (cause) {
      await Promise.allSettled(stagedIds.map((id) => request('/task-uploads/staged/' + id, { method: 'DELETE' })));
      setReceiptError(cause instanceof Error ? cause.message : 'Não foi possível registrar a operação.');
    } finally { setReceiving(undefined); }
  }
  async function download(itemId: string, file: Received['attachments'][number]) {
    try {
      const response = await request('/tasks/diligences/inbox/' + itemId + '/attachments/' + file.id);
      if (!response.ok) throw new Error();
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = file.originalName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setReceiptError('Não foi possível baixar o anexo.'); }
  }
  const data = loaded?.key === query ? loaded.data : undefined;
  return <section className="mx-auto max-w-5xl space-y-3">
    <h1 className="seaf-page-title">Acompanhamento de diligências</h1>
    {receiptError && <p role="alert" className="text-danger">{receiptError}</p>}
    <section className="space-y-2 rounded-lg border border-border bg-white p-4" aria-label="Diligências destinadas a mim">
      <h2 className="font-semibold">Diligências destinadas a mim</h2>
      {!inbox.length && !receiptError && <p className="text-sm text-muted">Nenhuma diligência pendente para esta conta.</p>}
      {inbox.map((item) => <article className="space-y-2 rounded border border-border p-2 text-sm" key={item.id}>
        <p>Diligência {item.ordinal} · {states[item.status]}</p>
        <p>{item.team}{item.sender && ' · ' + item.sender}</p>
        {item.draftDescription && item.draftDescription !== item.description && <p className="break-words">{item.draftDescription}</p>}
        <p className="break-words">{item.description}{item.officialReference && ' · ' + item.officialReference}</p>
        <p>Envio em {new Date(item.sentAt).toLocaleString('pt-BR')} · {item.days} {item.days === 1
          ? (item.unit === 'BUSINESS_DAYS' ? 'dia útil' : 'dia corrido')
          : (item.unit === 'BUSINESS_DAYS' ? 'dias úteis' : 'dias corridos')}</p>
        {item.dueAt && <p>Vencimento em {new Date(item.dueAt).toLocaleString('pt-BR')}</p>}
        <ul>{item.attachments.map((file) => <li key={file.id}><button className="break-all text-brand-700 underline" type="button"
          onClick={() => void download(item.id, file)}>Baixar {file.originalName}</button></li>)}</ul>
        <div className="flex flex-wrap gap-2">
          {item.canReceive && <button className="action-secondary" type="button" disabled={Boolean(receiving)}
            onClick={() => void sendEvent(item)}>Confirmar recebimento</button>}
          {item.canRespond && responding !== item.id && <button className="action-secondary" type="button" disabled={Boolean(receiving)}
            onClick={() => setResponding(item.id)}>Responder</button>}
        </div>
        {responding === item.id && <form className="space-y-2" onSubmit={(event) => {
          event.preventDefault();
          void sendEvent(item, event.currentTarget);
        }}>
          <label className="block">Resposta<textarea className="field" required name="details" minLength={5} maxLength={10000} /></label>
          <label className="block">Referência oficial<input className="field" required name="reference" minLength={3} maxLength={255} /></label>
          <label className="block">Anexos da resposta<input className="field text-xs" type="file" name="attachments" multiple accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx" /></label>
          <div className="flex flex-wrap gap-2">
            <button className="action-primary" disabled={Boolean(receiving)} type="submit">Enviar resposta</button>
            <button className="action-secondary" disabled={Boolean(receiving)} type="button" onClick={() => setResponding(undefined)}>Cancelar</button>
          </div>
        </form>}
      </article>)}
    </section>
    {canViewOverview && <>
    <label className="block max-w-xs">Situação<select className="field" value={filter} onChange={(event) => { setFilter(event.target.value); setPage(1); }}>
      {categories.map(([value,label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    {loaded?.key !== query && <p role="status">Carregando diligências…</p>}
    {loaded?.key === query && !data && <p role="alert">Não foi possível carregar as diligências.</p>}
    {data?.available === false && <p>O acompanhamento estará disponível após a migração aprovada.</p>}
    {data?.available && !data.items.length && <p>Nenhuma diligência encontrada.</p>}
    <ul className="space-y-2">{data?.items.map((item) => <li key={item.id} className="rounded-lg border border-border bg-white p-3">
      <Link className="font-semibold text-brand-700 underline" to={'/kanban/tarefas/' + item.taskId}>{item.cycle.title}</Link>
      <p className="text-sm text-muted">{item.task.team.name} · {states[item.status]}{item.ordinal ? ' · Diligência ' + item.ordinal : ''}</p>
      {item.dueAt && <p className="text-sm">Vencimento em {new Date(item.dueAt).toLocaleString('pt-BR')}</p>}
    </li>)}</ul>
    {data && data.total > 25 && <div className="flex gap-2">
      <button className="action-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
      <button className="action-secondary" disabled={data.total <= page * 25} onClick={() => setPage(page + 1)}>Próxima</button>
    </div>}
    </>}
  </section>;
}
