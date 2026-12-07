/* eslint-disable react-hooks/set-state-in-effect */
import { ArrowLeft, CalendarClock, Check, Clock3, ExternalLink, Link2, Pencil, RotateCcw, Timer, UserRound, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.tsx';
import { AssignmentForm, TaskAttachmentsPanel } from '../tasks/TaskDetailShared.tsx';
import { TaskDiligencesPanel } from '../tasks/TaskDiligencesPanel.tsx';
import { TaskDeliberationsPanel } from '../tasks/TaskDeliberationsPanel.tsx';
import { TaskAdministrativeOperationsPanel } from '../tasks/TaskAdministrativeOperationsPanel.tsx';
import { TaskLinksPanel } from '../tasks/TaskLinksPanel.tsx';
import { TaskLifecyclePanel } from '../tasks/TaskLifecyclePanel.tsx';
import { ImageGalleryPanel } from '../tasks/ImageGalleryPanel.tsx';
import { PriorityBadge, StatusBadge } from '../tasks/task-ui.tsx';

const key = () => crypto.randomUUID();
const duration = (value?: number) => {
  if (!value) return '0h 00min';
  const total = Math.floor(value / 60000);
  return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, '0')}min`;
};
const localeDate = (value?: string) => value ? new Date(value).toLocaleString('pt-BR') : '—';

export function TaskDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const boardUrl = `/kanban${location.search}`;
  const { request, upload, user } = useAuth();
  const [task, setTask] = useState<any>(null);
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [executionFiles, setExecutionFiles] = useState<File[]>([]);
  const [executionProgress, setExecutionProgress] = useState<Record<string, number>>({});
  const [executionUploading, setExecutionUploading] = useState(false);
  const canManage = ['ADMIN_MASTER', 'SECRETARY', 'MANAGER'].includes(user.role.code);
  const load = useCallback(async () => {
    const response = await request(`/tasks/${id}`);
    const json = await response.json();
    if (!response.ok) throw new Error(json.error?.message);
    setTask(json.data.task);
  }, [request, id]);
  useEffect(() => {
    load().catch((cause) => setError(cause.message));
  }, [load]);
  const assignmentTeamId = task?.team?.id;
  useEffect(() => {
    if (!canManage || !assignmentTeamId) return;
    let active = true;
    void request(`/tasks/eligible-assignees?teamId=${encodeURIComponent(assignmentTeamId)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const json = await response.json();
        if (active) setUsers(json.data?.users ?? []);
      }).catch(() => { if (active) setUsers([]); });
    return () => { active = false; };
  }, [request, canManage, assignmentTeamId, task?.cycle?.version]);
  const mutate = async (path, data, method = 'POST') => {
    setBusy(true);
    setError('');
    try {
      const body = { ...data };
      if (body.reason === '') delete body.reason;
      const response = await request(path, { method, headers: { 'idempotency-key': key() }, body: JSON.stringify(body) });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error?.message ?? 'Não foi possível concluir a operação.');
      if (path.endsWith('/reject')) { navigate(boardUrl); return true; }
      await load();
      return true;
    } catch (cause) {
      setError(cause.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  if (!task) return <p>{error || 'Carregando tarefa…'}</p>;

  const currentCycle = task.cycle;
  const cycle = task.cycles.find((item) => item.id === currentCycle.id);
  const currentAssignment = cycle?.assignments.find((item) => !item.endedAt);
  const own = currentAssignment?.userId === user.id;
  const isCreator = Boolean(
    (task?.createdById && task.createdById === user.id) ||
    (task?.createdBy?.id && task.createdBy.id === user.id)
  );
  const pending = cycle?.requests.find((item) => item.status === 'PENDING');
  const policy = currentCycle.deadlinePolicy;

  return (
    <div className="max-w-5xl">
      <Link to={boardUrl} className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-brand-700"><ArrowLeft size={17} />Voltar ao Kanban</Link>
      <section className="mt-4 rounded-2xl border border-border bg-white p-5 shadow-card sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-brand-700">Tarefa #{task.publicNumber} · Ciclo {currentCycle.cycleNumber}</p>
            <h1 className="mt-2 seaf-page-title">{currentCycle.title}</h1>
            <p className="mt-3 max-w-3xl whitespace-pre-wrap text-muted">{currentCycle.description}</p>
            {task.sigadocProcessNumber && task.sigadocProcessLink && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-border/80 bg-slate-50 p-2.5 sm:px-3 text-xs">
                <Link2 size={16} className="text-brand-700 shrink-0" />
                <span className="font-bold text-muted">Processo SIGADOC:</span>
                <span className="font-bold text-text">{task.sigadocProcessNumber}</span>
                <a
                  href={task.sigadocProcessLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-auto inline-flex items-center gap-1 font-bold text-brand-700 hover:text-brand-900"
                >
                  <span>Abrir processo</span>
                  <ExternalLink size={13} />
                </a>
              </div>
            )}
          </div>
          <div className="flex gap-2"><StatusBadge status={currentCycle.status} /><PriorityBadge priority={currentCycle.priority} /></div>
        </div>
        <dl className="mt-6 grid gap-4 border-t border-border pt-5 text-sm sm:grid-cols-3">
          <Info icon={UserRound} label="Responsável" value={currentAssignment?.user?.name ?? 'Sem responsável'} />
          <Info icon={CalendarClock} label="Equipe" value={task.team.name} />
          <Info label="Política de prazo" value={policy === 'RUNNING_CLOCK' ? 'Prazos corridos' : 'Calendário institucional'} />
        </dl>
        <dl className="mt-4 grid gap-4 border-t border-border pt-5 text-sm sm:grid-cols-3">
          {policy === 'RUNNING_CLOCK' && currentCycle.status === 'AWAITING_ACCEPTANCE' && (
            <>
              <Info icon={Clock3} label="Prazo de aceite" value={localeDate(currentCycle.acceptanceDeadlineAt)} />
              <Info label="Duração do aceite" value={`${currentCycle.acceptanceDurationMinutes} minutos`} />
            </>
          )}
          {policy === 'RUNNING_CLOCK' && currentCycle.status === 'IN_PROGRESS' && (
            <>
              <Info icon={Clock3} label="Prazo de execução" value={localeDate(currentCycle.executionDeadlineAt)} />
              <Info label="Duração da execução" value={`${currentCycle.executionDurationMinutes} minutos`} />
            </>
          )}
          {policy === 'LEGACY_CALENDAR' && (
            <Info icon={CalendarClock} label="Prazo do calendário" value={localeDate(currentCycle.deadlineAt)} />
          )}
        </dl>
        {currentCycle.overdue && <p className="mt-5 rounded-xl bg-red-50 p-3 font-bold text-danger">Esta tarefa está atrasada.</p>}
      </section>
      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-3 text-danger">{error}</p>}
      <TaskMetrics cycle={currentCycle} assignment={currentAssignment} policy={policy} />
      <TaskLifecyclePanel task={task} cycle={currentCycle} canManage={canManage} busy={busy} mutate={mutate} />
      <ImageGalleryPanel taskId={task.id} cycleVersion={currentCycle.version} />
      <TaskDiligencesPanel taskId={task.id} version={currentCycle.version} />
      <TaskDeliberationsPanel taskId={task.id} version={currentCycle.version} />
      <TaskAdministrativeOperationsPanel taskId={task.id} version={currentCycle.version} />
      <TaskLinksPanel key={`links-${task.id}`} taskId={task.id} version={currentCycle.version} />
      <TaskAttachmentsPanel taskId={task.id} cycle={currentCycle} upload={upload} request={request} files={executionFiles} setFiles={setExecutionFiles} progress={executionProgress} setProgress={setExecutionProgress} uploading={executionUploading} setUploading={setExecutionUploading} own={own} policy={policy} status={currentCycle.status} load={load} />

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        {own && currentCycle.status === 'AWAITING_ACCEPTANCE' && <Action title="Responder atribuição"><button disabled={busy} onClick={() => mutate(`/assignments/${currentAssignment.id}/accept`, { expectedVersion: currentCycle.version })} className="action-primary"><Check size={18} />Aceitar tarefa</button><ReasonAction label="Rejeitar atribuição" danger busy={busy} onSubmit={(reason) => mutate(`/assignments/${currentAssignment.id}/reject`, { expectedVersion: currentCycle.version, reason })} /></Action>}
        {own && currentCycle.status === 'IN_PROGRESS' && !pending && <Action title="Solicitações"><RequestActions busy={busy} version={currentCycle.version} taskId={id} mutate={mutate} policy={policy} /></Action>}
        {pending && <Action title="Solicitação pendente"><p className="text-sm text-muted">{pending.type === 'RETURN' ? 'Devolução' : 'Prorrogação'} solicitada em {localeDate(pending.createdAt)}.</p><p className="text-sm">{pending.reason}</p>{pending.proposedDeadlineAt && <p className="mt-2 text-xs">Novo vencimento proposto: {localeDate(pending.proposedDeadlineAt)}</p>}{canManage && <DecisionActions requestItem={pending} version={currentCycle.version} busy={busy} mutate={mutate} requireReason={user.role.code === 'ADMIN_MASTER'} />}</Action>}
        {own && currentCycle.status === 'IN_PROGRESS' && pending?.type !== 'RETURN' && <Action title="Concluir tarefa"><TextAction label="Descrição dos resultados" button="Concluir tarefa" busy={busy} onSubmit={(completionText) => mutate(`/tasks/${id}/complete`, { expectedVersion: currentCycle.version, completionText })} /></Action>}
        {canManage && ['PENDING', 'AWAITING_ACCEPTANCE', 'IN_PROGRESS'].includes(currentCycle.status) && <Action title={currentAssignment ? 'Reatribuir responsável' : 'Atribuir responsável'}><AssignmentForm users={users} version={currentCycle.version} busy={busy} policy={policy} isReassignment={Boolean(currentAssignment)} onSubmit={(data) => mutate(`/tasks/${id}/assignments`, data)} /></Action>}
        {isCreator && ['PENDING', 'AWAITING_ACCEPTANCE', 'IN_PROGRESS'].includes(currentCycle.status) && <Action title="Editar tarefa"><EditForm cycle={currentCycle} task={task} busy={busy} onSubmit={(data) => mutate(`/tasks/${id}`, data, 'PATCH')} /></Action>}
        {isCreator && ['PENDING', 'AWAITING_ACCEPTANCE', 'IN_PROGRESS'].includes(currentCycle.status) && <Action title="Cancelar tarefa"><ReasonAction label="Cancelar definitivamente" danger busy={busy} onSubmit={(reason) => mutate(`/tasks/${id}/cancel`, { expectedVersion: currentCycle.version, reason })} /></Action>}
      </div>
      <RequestHistory cycle={cycle} />
    </div>
  );
}

function TaskMetrics({ cycle, assignment, policy }) {
  const acceptedWithinDeadline = assignment?.acceptedAt && cycle?.acceptanceDeadlineAt
    ? new Date(assignment.acceptedAt) <= new Date(cycle.acceptanceDeadlineAt)
    : null;
  return (
    <section className="mt-5 grid gap-3 rounded-2xl border border-border bg-brand-100/40 p-4 sm:grid-cols-4">
      {policy === 'RUNNING_CLOCK' && cycle.status === 'AWAITING_ACCEPTANCE' && (
        <>
          <Info icon={Timer} label="Espera para aceite" value={duration(assignment?.waitingMilliseconds)} />
          <Info label="Aceite dentro do prazo" value={acceptedWithinDeadline === null ? '—' : acceptedWithinDeadline ? 'Sim' : 'Não'} />
          <Info icon={Clock3} label="Prazo de aceite" value={localeDate(cycle.acceptanceDeadlineAt)} />
        </>
      )}
      {policy === 'RUNNING_CLOCK' && cycle.status === 'IN_PROGRESS' && (
        <>
          <Info icon={Timer} label="Tempo decorrido" value={duration(assignment?.elapsedMilliseconds)} />
          <Info icon={Clock3} label="Prazo de execução" value={localeDate(cycle.executionDeadlineAt)} />
          <Info label="Execução atrasada" value={cycle.executionDeadlineAt ? (new Date(cycle.executionDeadlineAt) < new Date() ? 'Sim' : 'Não') : '—'} />
        </>
      )}
      {policy === 'LEGACY_CALENDAR' && (
        <>
          <Info icon={CalendarClock} label="Prazo do calendário" value={localeDate(cycle.deadlineAt)} />
          <Info label="Atrasada" value={cycle.overdue ? 'Sim' : 'Não'} />
        </>
      )}
    </section>
  );
}

function RequestHistory({ cycle }) {
  return (
    <section className="mt-7">
      <h2 className="text-xl font-extrabold">Solicitações e prazos</h2>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {cycle?.requests.map((item) => (
          <article className="rounded-xl border border-border bg-white p-4" key={item.id}>
            <div className="flex justify-between gap-3">
              <p className="font-bold">{item.type === 'RETURN' ? 'Devolução' : 'Prorrogação'}</p>
              <span className="text-xs font-bold text-brand-700">{item.status}</span>
            </div>
            <p className="mt-2 text-sm text-muted">{item.reason}</p>
            {item.proposedDeadlineAt && <p className="mt-2 text-xs">Novo vencimento proposto: {localeDate(item.proposedDeadlineAt)}</p>}
            {item.decisionReason && <p className="mt-2 text-xs">Decisão: {item.decisionReason}</p>}
          </article>
        ))}
        {cycle?.deadlineChanges.map((change) => (
          <article className="rounded-xl border border-border bg-white p-4" key={change.id}>
            <p className="font-bold">Prazo alterado</p>
            <p className="mt-2 text-xs text-muted">De {localeDate(change.oldDeadlineAt)} para {localeDate(change.newDeadlineAt)}</p>
            <p className="mt-1 text-xs">{change.reason}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function RequestActions({ taskId, version, mutate, busy, policy: _policy }) {
  const [type, setType] = useState('RETURN');
  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.currentTarget));
      const payload: { type: string; reason: FormDataEntryValue; expectedVersion: number; proposedDeadlineAt?: string } = { type, reason: data.reason, expectedVersion: version };
      if (type === 'EXTENSION') payload.proposedDeadlineAt = new Date(String(data.proposedDeadlineAt)).toISOString();
      mutate(`/tasks/${taskId}/requests`, payload);
    }} className="space-y-3">
      <select className="field" value={type} onChange={(event) => setType(event.target.value)}>
        <option value="RETURN">Solicitar devolução</option>
        <option value="EXTENSION">Solicitar prorrogação</option>
      </select>
      {type === 'EXTENSION' && (
        <>
          <label className="text-xs font-bold text-muted block mb-1">Novo vencimento (execução)</label>
          <input className="field" name="proposedDeadlineAt" type="datetime-local" required />
        </>
      )}
      <textarea className="field" aria-label="Justificativa" name="reason" placeholder="Justificativa obrigatória" minLength={5} required />
      <button disabled={busy} className="action-secondary"><RotateCcw size={18} />Enviar solicitação</button>
    </form>
  );
}

function DecisionActions({ requestItem, version, mutate, busy, requireReason }) {
  const [reason, setReason] = useState('');
  return (
    <div className="mt-4 space-y-3">
      <textarea className="field" value={reason} onChange={(event) => setReason(event.target.value)} placeholder={requireReason ? 'Justificativa obrigatória' : 'Observação da decisão'} required={requireReason} />
      <div className="flex flex-wrap gap-2">
        <button disabled={busy || (requireReason && !reason.trim())} onClick={() => mutate(`/requests/${requestItem.id}/approve`, { expectedVersion: version, ...(reason ? { reason } : {}) })} className="action-primary"><Check size={18} />Aprovar</button>
        <button disabled={busy || reason.trim().length < 5} onClick={() => mutate(`/requests/${requestItem.id}/deny`, { expectedVersion: version, reason })} className="action-danger"><X size={18} />Negar</button>
      </div>
    </div>
  );
}

function Info({ icon: Icon = null, label, value }) {
  return (
    <div>
      <dt className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted">{Icon && <Icon size={15} />}{label}</dt>
      <dd className="mt-1 font-semibold">{value}</dd>
    </div>
  );
}
function Action({ title, children }) {
  return (
    <section className="rounded-2xl border border-border bg-white p-5">
      <h2 className="mb-4 font-extrabold">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}
function ReasonAction({ label, onSubmit, busy, danger }) {
  const [reason, setReason] = useState('');
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSubmit(reason); }} className="space-y-3">
      <textarea aria-label="Justificativa" placeholder="Justificativa obrigatória" minLength={5} required value={reason} onChange={(event) => setReason(event.target.value)} className="field" />
      <button disabled={busy} className={danger ? 'action-danger' : 'action-secondary'}><X size={18} />{label}</button>
    </form>
  );
}
function TextAction({ label, button, onSubmit, busy }) {
  const [value, setValue] = useState('');
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSubmit(value); }}>
      <textarea aria-label={label} placeholder={label} minLength={10} required value={value} onChange={(event) => setValue(event.target.value)} className="field" />
      <button disabled={busy} className="action-primary mt-3"><Check size={18} />{button}</button>
    </form>
  );
}
function EditForm({ cycle, task, onSubmit, busy }) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const raw = Object.fromEntries(new FormData(event.currentTarget));
        const num = String(raw.sigadocProcessNumber || '').trim();
        const link = String(raw.sigadocProcessLink || '').trim();
        const data: any = {
          title: String(raw.title || '').trim(),
          description: String(raw.description || '').trim(),
          priority: raw.priority,
          reason: String(raw.reason || '').trim(),
          expectedVersion: cycle.version,
        };
        if (num && link) {
          data.sigadocProcessNumber = num;
          data.sigadocProcessLink = link;
        } else if (task?.sigadocProcessNumber || task?.sigadocProcessLink) {
          data.sigadocProcessNumber = null;
          data.sigadocProcessLink = null;
        }
        onSubmit(data);
      }}
      className="space-y-3"
    >
      <input aria-label="Título" name="title" defaultValue={cycle.title} required className="field" />
      <textarea aria-label="Descrição" name="description" defaultValue={cycle.description} required className="field" />
      <select aria-label="Prioridade" name="priority" defaultValue={cycle.priority} className="field">
        <option value="LOW">Baixa</option>
        <option value="NORMAL">Normal</option>
        <option value="HIGH">Alta</option>
        <option value="URGENT">Urgente</option>
      </select>
      <div className="rounded-xl border border-border/80 bg-slate-50/50 p-2.5 space-y-2">
        <p className="text-xs font-bold text-muted uppercase">Processo SIGADOC (opcional)</p>
        <input
          aria-label="Número do processo SIGADOC"
          name="sigadocProcessNumber"
          defaultValue={task?.sigadocProcessNumber || ''}
          placeholder="Número do processo SIGADOC"
          className="field text-xs"
        />
        <input
          aria-label="Link do processo SIGADOC"
          type="url"
          name="sigadocProcessLink"
          defaultValue={task?.sigadocProcessLink || ''}
          placeholder="https://..."
          className="field text-xs"
        />
      </div>
      <textarea aria-label="Justificativa" name="reason" placeholder="Justificativa da alteração" required minLength={5} className="field" />
      <button disabled={busy} className="action-secondary"><Pencil size={18} />Salvar alterações</button>
    </form>
  );
}
