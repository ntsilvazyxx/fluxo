import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext.tsx';

type TaskLink = { id: string; url: string };
type LinksState = { available: boolean; canManage: boolean; links: TaskLink[] };

export function TaskLinksPanel({ taskId, version, onChange }: {
  taskId: string; version?: number; onChange?: () => void;
}) {
  const { request, user } = useAuth();
  const [state, setState] = useState<LinksState>();
  const [url, setUrl] = useState('');
  const [editId, setEditId] = useState<string>();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const path = `/tasks/${taskId}/links`;
  const load = useCallback(async () => {
    const response = await request(path);
    const json = await response.json();
    if (!response.ok) throw new Error(json.error?.message ?? 'Não foi possível carregar os links.');
    if (typeof json.data?.available !== 'boolean' || !Array.isArray(json.data.links)) throw new Error('Resposta inválida de links.');
    return json.data as LinksState;
  }, [request, path]);

  useEffect(() => {
    let active = true;
    void load().then((data) => { if (active) setState(data); })
      .catch(() => { if (active) setError('Não foi possível carregar os links.'); });
    return () => { active = false; };
  }, [load, version]);

  const save = async (method: 'POST' | 'PATCH' | 'DELETE', linkId?: string) => {
    setBusy(true);
    setError('');
    try {
      const response = await request(linkId ? `${path}/${linkId}` : path, {
        method,
        headers: { 'idempotency-key': crypto.randomUUID(), 'content-type': 'application/json' },
        body: JSON.stringify({ url: method === 'DELETE' ? undefined : url, reason: reason.trim() || undefined }),
      });
      if (!response.ok) {
        const json = await response.json();
        throw new Error(json.error?.details?.[0]?.message ?? json.error?.message ?? 'Não foi possível salvar a alteração.');
      }
      setUrl('');
      setEditId(undefined);
      setReason('');
      setState(await load());
      onChange?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a alteração.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3 rounded-xl border border-border bg-white p-4" aria-label="Links vinculados">
      <h3 className="text-sm font-bold">Links vinculados</h3>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {state?.available === false && <p className="text-sm text-muted">Disponível após a atualização do banco.</p>}
      {!state && !error && <p role="status" className="text-sm text-muted">Carregando links…</p>}
      {state?.available && state.links.length === 0 && <p className="text-sm text-muted">Nenhum link vinculado.</p>}
      <ul className="space-y-2">
        {state?.links.map((link) => (
          <li key={link.id} className="flex flex-wrap items-center gap-2">
            <a href={link.url} target="_blank" rel="noopener noreferrer" className="break-all text-sm text-brand-700 underline">{link.url}</a>
            {state.canManage && <>
              <button type="button" disabled={busy} onClick={() => { setEditId(link.id); setUrl(link.url); }} className="action-secondary">Editar</button>
              <button type="button" disabled={busy || (user.role.code === 'ADMIN_MASTER' && reason.trim().length < 5)} onClick={() => void save('DELETE', link.id)} className="action-danger">Remover</button>
            </>}
          </li>
        ))}
      </ul>
      {state?.canManage && (
        <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void save(editId ? 'PATCH' : 'POST', editId); }}>
          <label className="block text-sm">URL<input className="field mt-1" type="url" placeholder="https://exemplo.org" required maxLength={2048} value={url} onChange={(event) => setUrl(event.target.value)} /></label>
          {user.role.code === 'ADMIN_MASTER' && <label className="block text-sm">Justificativa administrativa<input className="field mt-1" required minLength={5} maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} /></label>}
          <div className="flex gap-2">
            <button className="action-primary" disabled={busy} type="submit">{editId ? 'Salvar link' : 'Adicionar link'}</button>
            {editId && <button className="action-secondary" disabled={busy} type="button" onClick={() => { setEditId(undefined); setUrl(''); }}>Cancelar edição</button>}
          </div>
        </form>
      )}
    </section>
  );
}
