import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.tsx';

type Pending = { id: string; taskId: string; title: string; requestedBy: { name: string } };

export function PendingDeliberationsPage() {
  const { request } = useAuth();
  const [items, setItems] = useState<Pending[]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void request('/tasks/deliberations/pending').then(async (response) => {
      if (!response.ok) throw new Error();
      const body = await response.json();
      if (active) setItems(body.data.items);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [request]);
  return <section className="mx-auto max-w-4xl space-y-3">
    <h1 className="seaf-page-title">Deliberações pendentes</h1>
    {error && <p role="alert">Não foi possível consultar as deliberações.</p>}
    {!error && !items && <p role="status">Carregando…</p>}
    {items?.length === 0 && <p>Nenhuma deliberação pendente para você.</p>}
    <ul className="space-y-2">
      {items?.map((item) => <li key={item.id} className="rounded-lg border border-border bg-white p-3">
        <Link className="font-semibold text-brand-700 underline" to={'/kanban/tarefas/' + item.taskId}>{item.title}</Link>
        <p className="text-sm text-muted">Solicitante: {item.requestedBy.name}</p>
      </li>)}
    </ul>
  </section>;
}
