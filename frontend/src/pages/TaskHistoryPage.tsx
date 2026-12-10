import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/AuthContext.tsx';
import { EmptyTasks, StatusBadge, TaskCard } from '../tasks/task-ui.tsx';
import { useTasks } from '../tasks/useTasks.ts';

const participationLabels: Record<string, string> = {
  COMPLETED_BY_ME: 'Concluída por você',
  CURRENT_ASSIGNEE: 'Responsável atual',
  HISTORICAL: 'Participação anterior',
};

export function TaskHistoryPage() {
  const { request } = useAuth();
  const [teams, setTeams] = useState<{ id: string; name: string }[]>([]);
  const [teamId, setTeamId] = useState('');
  const [status, setStatus] = useState('');
  const [participation, setParticipation] = useState<'current' | 'historical' | 'all'>('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    let active = true;
    void request('/teams').then(async (res) => {
      if (!res.ok) return;
      const body = await res.json().catch(() => null);
      if (active) setTeams(body?.data?.teams ?? []);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [request]);

  const queryPath = useMemo(() => {
    const params = new URLSearchParams({ pageSize: '100', participation });
    if (teamId) params.set('teamId', teamId);
    if (status) params.set('status', status);
    if (search.trim()) params.set('search', search.trim());
    return `/task-history?${params.toString()}`;
  }, [participation, search, status, teamId]);

  const { tasks, loading, error } = useTasks(queryPath);

  return (
    <>
      <header className="text-center">
        <p className="text-sm font-bold text-brand-700">Histórico</p>
        <h1 className="mt-1 text-3xl font-extrabold">Tarefas encerradas e participações</h1>
        <p className="mt-2 text-muted">Entregas concluídas, canceladas e histórico individual preservado entre equipes.</p>
      </header>

      <div className="mt-6 grid gap-2.5 rounded-xl border border-border bg-white p-3.5 sm:grid-cols-4">
        <label className="block text-xs font-semibold">
          Buscar
          <input
            className="field mt-1"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Título ou nº"
          />
        </label>
        <label className="block text-xs font-semibold">
          Equipe de origem
          <select className="field mt-1" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
            <option value="">Todas as equipes</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label className="block text-xs font-semibold">
          Situação
          <select className="field mt-1" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todas</option>
            <option value="COMPLETED">Concluída</option>
            <option value="CANCELLED">Cancelada</option>
          </select>
        </label>
        <label className="block text-xs font-semibold">
          Participação
          <select className="field mt-1" value={participation} onChange={(e) => setParticipation(e.target.value as 'current' | 'historical' | 'all')}>
            <option value="all">Todas (atuais e anteriores)</option>
            <option value="current">Encerradas</option>
            <option value="historical">Participação anterior</option>
          </select>
        </label>
      </div>

      {error && <p role="alert" className="mt-6 text-center text-danger">{error}</p>}
      {loading ? (
        <p className="mt-8 text-center">Carregando…</p>
      ) : tasks.length ? (
        <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {tasks.map((task) => (
            <div key={task.id}>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <StatusBadge status={task.cycle.status} />
                {task.participationKind && (
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    {participationLabels[task.participationKind] ?? task.participationKind}
                  </span>
                )}
              </div>
              <TaskCard task={task} />
            </div>
          ))}
        </div>
      ) : (
        <div className="mx-auto mt-7 w-full max-w-2xl">
          <EmptyTasks history />
        </div>
      )}
    </>
  );
}
