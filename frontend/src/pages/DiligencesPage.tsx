import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.tsx';

type Entry = { id: string; taskId: string; status: string; ordinal: number | null; dueAt: string | null; cycle: { title: string }; task: { team: { name: string } } };
type Received = { id: string; taskId: string; ordinal: number; status: string; dueAt: string; cycle: { version: number }; events: { details: string; officialReference: string | null }[] };
type Result = { available: boolean; total: number; items: Entry[] };
const categories = [
  ['', 'Todas'], ['open', 'Em aberto'], ['overdue', 'Vencidas'], ['response', 'Respostas registradas'], ['pendingClose', 'Encerramentos pendentes'],
];
const states: Record<string,string> = {
  DRAFT: 'Rascunho', SENT: 'Enviada', WAITING_RESPONSE: 'Aguardando resposta', RESPONSE_RECORDED: 'Resposta registrada',
  CLOSED_MET: 'Encerrada com atendimento', CLOSED_UNMET: 'Encerrada sem atendimento', CANCELLED: 'Cancelada',
};

export function DiligencesPage() {
  const { request } = useAuth();
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [inbox, setInbox] = useState<Received[]>([]);
  const [receiptError, setReceiptError] = useState('');
  const [receiving, setReceiving] = useState<string>();
  const [loaded, setLoaded] = useState<{ key: string; data?: Result }>();
  const query = new URLSearchParams({ page: String(page), ...(filter && { filter }) }).toString();
  useEffect(() => {
    let active = true;
    void request('/tasks/diligences/overview?' + query).then(async (response) => {
      if (!response.ok) throw new Error();
      const data = (await response.json()).data;
      if (active) setLoaded({ key: query, data });
    }).catch(() => { if (active) setLoaded({ key: query }); });
    return () => { active = false; };
  }, [request, query]);
  useEffect(() => {
    let active = true;
    void request('/tasks/diligences/inbox').then(async (response) => {
      if (!response.ok) throw new Error();
      const body = await response.json();
      if (active) setInbox(body.data.items);
    }).catch(() => { if (active) setReceiptError('Não foi possível consultar diligências destinadas a você.'); });
    return () => { active = false; };
  }, [request]);
  async function receive(item: Received) {
    setReceiving(item.id);
    setReceiptError('');
    try {
      const result = await request('/tasks/' + item.taskId + '/diligences/' + item.id + '/events', {
        method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
        body: JSON.stringify({ kind: 'RECEIVE', expectedVersion: item.cycle.version, details: 'Recebimento confirmado pelo destinatário autenticado.' }),
      });
      if (!result.ok) {
        const body = await result.json();
        throw new Error(body.error?.message ?? 'Não foi possível confirmar o recebimento.');
      }
      setInbox((items) => items.map((entry) => entry.id === item.id ? { ...entry, status: 'WAITING_RESPONSE' } : entry));
    } catch (cause) {
      setReceiptError(cause instanceof Error ? cause.message : 'Não foi possível confirmar o recebimento.');
    } finally { setReceiving(undefined); }
  }
  const data = loaded?.key === query ? loaded.data : undefined;
  return <section className="mx-auto max-w-5xl space-y-3">
    <h1 className="seaf-page-title">Acompanhamento de diligências</h1>
    {receiptError && <p role="alert" className="text-danger">{receiptError}</p>}
    {inbox.length > 0 && <section className="space-y-2 rounded-lg border border-border bg-white p-4" aria-label="Diligências destinadas a mim">
      <h2 className="font-semibold">Diligências destinadas a mim</h2>
      {inbox.map((item) => <article className="space-y-2 rounded border border-border p-2 text-sm" key={item.id}>
        <p>Diligência {item.ordinal} · {states[item.status]}</p>
        {item.events[0] && <p className="break-words">{item.events[0].details} · {item.events[0].officialReference}</p>}
        {item.status === 'SENT' && <button className="action-secondary" type="button" disabled={Boolean(receiving)}
          onClick={() => void receive(item)}>Confirmar recebimento</button>}
      </article>)}
    </section>}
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
  </section>;
}
