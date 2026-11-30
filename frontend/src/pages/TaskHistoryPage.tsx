import { EmptyTasks, StatusBadge, TaskCard } from '../tasks/task-ui.tsx';
import { useTasks } from '../tasks/useTasks.ts';

export function TaskHistoryPage() {
  const { tasks, loading, error } = useTasks('/task-history?pageSize=100');

  return (
    <>
      <header className="text-center">
        <p className="text-sm font-bold text-brand-700">Histórico</p>
        <h1 className="mt-1 text-3xl font-extrabold">Tarefas encerradas</h1>
        <p className="mt-2 text-muted">Entregas concluídas e tarefas canceladas, preservadas para consulta.</p>
      </header>

      {error && <p role="alert" className="mt-6 text-center text-danger">{error}</p>}
      {loading ? (
        <p className="mt-8 text-center">Carregando…</p>
      ) : tasks.length ? (
        <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {tasks.map((task) => (
            <div key={task.id}>
              <div className="mb-2"><StatusBadge status={task.cycle.status} /></div>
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
