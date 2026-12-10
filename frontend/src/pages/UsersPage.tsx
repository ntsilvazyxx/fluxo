import { ArrowLeftRight, Check, KeyRound, Pencil, Plus, Search, UserCheck, UserX, Users, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext.tsx';
import { getRoleLabel, getSelectableRoles } from '../auth/roles.ts';

type TeamLink = {
  id: string;
  kind: 'member' | 'manager';
  teamId: string;
  teamName: string;
  teamIsActive: boolean;
  startedAt: string;
  endedAt: string | null;
  isActive: boolean;
};
type User = {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  role: { code: string; label: string };
  teamLinks?: { active: TeamLink[]; history: TeamLink[] };
};
type TeamOption = { id: string; name: string; isActive: boolean };

export function UsersPage() {
  const { request, user: actor, logout } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [teams, setTeams] = useState<TeamOption[]>([]);
  const [query, setQuery] = useState('');
  const [formMode, setFormMode] = useState<'create' | 'edit' | null>(null);
  const [editing, setEditing] = useState<User | null>(null);
  const [selectedRoleCode, setSelectedRoleCode] = useState('TECHNICIAN');
  const [createTeamId, setCreateTeamId] = useState('');
  const [createTeamKind, setCreateTeamKind] = useState<'member' | 'manager'>('member');
  const [managingTeams, setManagingTeams] = useState<User | null>(null);
  const [transferTargetId, setTransferTargetId] = useState('');
  const [resetting, setResetting] = useState<User | null>(null);
  const [changingStatus, setChangingStatus] = useState<User | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusResultUncertain, setStatusResultUncertain] = useState(false);
  const statusSubmissionInFlight = useRef(false);
  const teamTransferInFlight = useRef(false);

  const load = useCallback(async () => {
    const response = await request('/users');
    const body = await response.json();
    if (!response.ok) throw new Error(body.error?.message ?? 'Não foi possível carregar usuários.');
    setUsers(body.data?.users ?? []);
  }, [request]);

  const loadTeams = useCallback(async () => {
    try {
      const response = await request('/teams');
      if (!response.ok) return;
      const body = await response.json().catch(() => null);
      setTeams(body?.data?.teams ?? []);
    } catch {
      // Optional auxiliary lookup
    }
  }, [request]);

  useEffect(() => {
    void Promise.resolve().then(load).catch((cause) => setError(cause instanceof Error ? cause.message : 'Erro ao carregar usuários.'));
  }, [load]);

  useEffect(() => {
    if (!managingTeams) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        setManagingTeams(null);
        setTransferTargetId('');
        setError('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [managingTeams, busy]);

  const visible = useMemo(
    () => users.filter((item) => `${item.name} ${item.email}`.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR').trim())),
    [query, users],
  );
  const canCreate = ['ADMIN_MASTER', 'SECRETARY'].includes(actor.role.code);
  const canEdit = actor.role.code === 'ADMIN_MASTER';
  const selectableRoles = useMemo(() => getSelectableRoles(actor.role.code), [actor.role.code]);

  const replaceUser = (updated: User) => {
    setUsers((items) => items.map((item) => item.id === updated.id ? { ...item, ...updated } : item));
    setManagingTeams((current) => (current?.id === updated.id ? { ...current, ...updated } : current));
  };
  const closeModals = () => {
    setFormMode(null);
    setEditing(null);
    setResetting(null);
    setChangingStatus(null);
    setManagingTeams(null);
    setTransferTargetId('');
    setStatusResultUncertain(false);
  };
  const activeTeams = useMemo(() => teams.filter((team) => team.isActive), [teams]);

  const openTeamManager = (target: User) => {
    void loadTeams();
    setManagingTeams(target);
    setTransferTargetId('');
    setError('');
    setMessage('');
  };

  const submitTeamChange = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!managingTeams || !transferTargetId || teamTransferInFlight.current) return;
    teamTransferInFlight.current = true;
    setBusy(true); setError(''); setMessage('');
    try {
      const activeLinks = managingTeams.teamLinks?.active ?? [];
      const sourceLink = activeLinks.length === 1 ? activeLinks[0] : null;
      const response = await request(`/users/${managingTeams.id}/team-transfer`, {
        method: 'POST',
        body: JSON.stringify({
          ...(sourceLink ? { sourceLinkId: sourceLink.id } : {}),
          targetTeamId: transferTargetId,
          targetKind: sourceLink?.kind ?? 'member',
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? 'Não foi possível alterar a equipe.');
      if (body.data?.user) replaceUser(body.data.user);
      const changedSelf = managingTeams.id === actor.id;
      setManagingTeams(null);
      setTransferTargetId('');
      setMessage('Equipe alterada com sucesso.');
      if (changedSelf) await logout();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível alterar a equipe.');
    } finally {
      teamTransferInFlight.current = false;
      setBusy(false);
    }
  };

  const submitForm = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true); setError(''); setMessage('');
    const form = new FormData(event.currentTarget);
    const newEmail = String(form.get('newEmail') ?? '').trim();
    const payload = editing
      ? { name: String(form.get('name') ?? ''), roleCode: String(form.get('roleCode') ?? ''), reason: String(form.get('reason') ?? ''), ...(newEmail ? { email: newEmail } : {}) }
      : {
          name: String(form.get('name') ?? ''),
          email: String(form.get('email') ?? ''),
          password: String(form.get('password') ?? ''),
          roleCode: String(form.get('roleCode') ?? ''),
          ...(createTeamId ? { teamId: createTeamId, teamLinkKind: createTeamKind } : {}),
        };
    try {
      const response = await request(editing ? `/users/${editing.id}` : '/users', { method: editing ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? 'Não foi possível salvar o usuário.');
      if (editing) replaceUser(body.data.user);
      else setUsers((items) => [...items, body.data.user].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
      closeModals();
      if (editing?.id === actor.id && body.data.user.email !== editing.email) {
        await logout();
      } else {
        setMessage(editing ? 'Usuário atualizado com sucesso.' : 'Usuário cadastrado com sucesso.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar o usuário.');
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!resetting) return;
    const form = new FormData(event.currentTarget);
    setError(''); setMessage('');
    setBusy(true);
    try {
      const response = await request(`/users/${resetting.id}/password-reset`, {
        method: 'POST',
        body: JSON.stringify({ reason: String(form.get('reason') ?? '') }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? 'Não foi possível iniciar a recuperação.');
      const target = resetting;
      setResetting(null);
      if (target.id === actor.id) {
        await logout();
      } else {
        setMessage(`Recuperação de ${target.name} encaminhada para envio. As sessões ativas foram encerradas.`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível iniciar a recuperação.');
    } finally {
      setBusy(false);
    }
  };

  const submitStatus = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!changingStatus || statusSubmissionInFlight.current) return;
    statusSubmissionInFlight.current = true;
    const form = new FormData(event.currentTarget);
    const desiredIsActive = !changingStatus.isActive;
    setBusy(true); setError(''); setMessage('');
    try {
      let response: Response;
      try {
        response = await request(`/users/${changingStatus.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ isActive: desiredIsActive, reason: String(form.get('reason') ?? '') }),
        });
      } catch {
        setStatusResultUncertain(true);
        setError('Não foi possível confirmar a alteração por uma falha de conexão. Verifique a situação atual antes de tentar novamente.');
        return;
      }
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error?.message ?? `Não foi possível alterar a situação do usuário (HTTP ${response.status}).`);
      if (!body?.data?.user) {
        setStatusResultUncertain(true);
        setError('O servidor respondeu, mas não foi possível confirmar o resultado. Verifique a situação atual antes de tentar novamente.');
        return;
      }
      replaceUser(body.data.user);
      setMessage(changingStatus.isActive ? 'Usuário inativado. Sessões ativas foram encerradas.' : 'Usuário reativado com sucesso.');
      setChangingStatus(null);
      setStatusResultUncertain(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível alterar a situação do usuário.');
    } finally {
      statusSubmissionInFlight.current = false;
      setBusy(false);
    }
  };

  const verifyStatus = async () => {
    if (!changingStatus || statusSubmissionInFlight.current) return;
    statusSubmissionInFlight.current = true;
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await request(`/users/${changingStatus.id}`);
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error?.message ?? `Não foi possível consultar a situação do usuário (HTTP ${response.status}).`);
      if (!body?.data?.user) throw new Error('O servidor retornou uma resposta inválida ao consultar o usuário.');
      const current = body.data.user as User;
      replaceUser(current);
      if (current.isActive !== changingStatus.isActive) {
        setMessage(changingStatus.isActive ? 'A consulta confirmou que o usuário foi inativado.' : 'A consulta confirmou que o usuário foi reativado.');
        setChangingStatus(null);
        setStatusResultUncertain(false);
      } else {
        setStatusResultUncertain(false);
        setError(`A consulta confirmou que o usuário continua ${current.isActive ? 'ativo' : 'inativo'}. Você pode tentar novamente.`);
      }
    } catch (cause) {
      setStatusResultUncertain(true);
      setError(cause instanceof TypeError
        ? 'Ainda não foi possível consultar o servidor. Não repita a alteração até confirmar a situação atual.'
        : cause instanceof Error ? cause.message : 'Não foi possível consultar a situação atual do usuário.');
    } finally {
      statusSubmissionInFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <section className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="seaf-page-title tracking-tight">Usuários</h1>
          <p className="mt-2 seaf-page-description text-muted">Consulte e administre usuários autorizados.</p>
        </div>
        {canCreate && (
          <button
            className="action-primary"
            onClick={() => {
              const initialRole = selectableRoles[0]?.code ?? 'TECHNICIAN';
              setEditing(null);
              setSelectedRoleCode(initialRole);
              setCreateTeamId('');
              setCreateTeamKind('member');
              setFormMode('create');
              setError('');
              setMessage('');
              void loadTeams();
            }}
          >
            <Plus size={18} />Novo usuário
          </button>
        )}
      </div>

      <label className="relative mt-7 block">
        <Search className="absolute left-3 top-3 text-muted" size={18} />
        <input className="field pl-10" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Pesquisar por nome ou e-mail" aria-label="Pesquisar usuários" />
      </label>

      {message && <p role="status" className="mt-4 rounded-xl bg-brand-100 p-3 text-sm text-brand-900">{message}</p>}
      {error && !formMode && !changingStatus && !resetting && !managingTeams && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-danger">{error}</p>}

      <div className="mt-5 divide-y divide-border overflow-hidden rounded-xl border border-border bg-white">
        {visible.length ? visible.map((item) => (
          <article key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="font-semibold">{item.name}</p>
              <p className="truncate text-sm text-muted">{item.email}</p>
              {item.teamLinks && (
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                  {item.teamLinks.active.length ? item.teamLinks.active.map((link) => (
                    <span
                      key={link.id}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${
                        link.kind === 'manager'
                          ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                          : 'border-sky-200 bg-sky-50 text-sky-800'
                      }`}
                    >
                      {link.teamName} · {link.kind === 'manager' ? 'Gestor' : 'Membro'}
                    </span>
                  )) : (
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-600">
                      Sem equipe vinculada
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-xs font-semibold ${item.isActive ? 'text-brand-900' : 'text-muted'}`}>{getRoleLabel(item.role)} · {item.isActive ? 'Ativo' : 'Inativo'}</span>
              {canCreate && (
                <button
                  className="grid min-h-11 min-w-11 place-items-center rounded-lg text-brand-700 hover:bg-brand-100"
                  aria-label={`Equipes de ${item.name}`}
                  title="Gerenciar equipes e vínculos"
                  onClick={() => openTeamManager(item)}
                >
                  <Users size={17} />
                </button>
              )}
              {canEdit && <>
                <button className="grid min-h-11 min-w-11 place-items-center rounded-lg text-brand-700 hover:bg-brand-100" aria-label={`Editar ${item.name}`} onClick={() => { setEditing(item); setSelectedRoleCode(item.role.code); setFormMode('edit'); setError(''); setMessage(''); }}><Pencil size={17} /></button>
                <button className="grid min-h-11 min-w-11 place-items-center rounded-lg text-brand-700 hover:bg-brand-100" aria-label={`Iniciar recuperação de ${item.name}`} onClick={() => { setResetting(item); setError(''); setMessage(''); }}><KeyRound size={17} /></button>
                {item.id !== actor.id && <button className={`grid min-h-11 min-w-11 place-items-center rounded-lg hover:bg-brand-100 ${item.isActive ? 'text-danger' : 'text-success'}`} aria-label={item.isActive ? `Inativar ${item.name}` : `Reativar ${item.name}`} onClick={() => { setChangingStatus(item); setStatusResultUncertain(false); setError(''); setMessage(''); }}>{item.isActive ? <UserX size={17} /> : <UserCheck size={17} />}</button>}
              </>}
            </div>
          </article>
        )) : <p className="p-8 text-center text-sm text-muted">Nenhum usuário encontrado.</p>}
      </div>

      {formMode && (
        <div className="fixed inset-0 z-60 grid place-items-center bg-slate-950/40 p-4" role="dialog" aria-modal="true" aria-labelledby="user-form-title">
          <form onSubmit={submitForm} className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-panel">
            <div className="flex items-center justify-between">
              <h2 id="user-form-title" className="text-lg font-bold">{editing ? 'Editar usuário' : 'Novo usuário'}</h2>
              <button type="button" onClick={closeModals} disabled={busy} className="grid size-10 place-items-center rounded-lg hover:bg-background" aria-label="Fechar"><X size={19} /></button>
            </div>
            <div className="mt-5 space-y-4">
              <label className="block text-sm font-semibold">Nome<input className="field mt-1" name="name" defaultValue={editing?.name ?? ''} minLength={3} maxLength={160} required autoFocus /></label>
              {editing ? <>
                <label className="block text-sm font-semibold">
                  E-mail atual
                  <input className="field mt-1 bg-background text-muted" type="email" value={editing.email} readOnly />
                </label>
                <div>
                  <label htmlFor="user-new-email" className="block text-sm font-semibold">Novo e-mail</label>
                  <input id="user-new-email" className="field mt-1" name="newEmail" type="email" maxLength={254} autoComplete="off" aria-describedby="user-new-email-hint" />
                  <p id="user-new-email-hint" className="mt-1 text-xs text-muted">
                    Deixe em branco para manter o atual. {editing.id === actor.id
                      ? 'Se alterar, entre novamente com o novo e-mail.'
                      : 'A alteração encerra as sessões do usuário.'}
                  </p>
                </div>
              </> : <>
                <label className="block text-sm font-semibold">E-mail<input className="field mt-1" name="email" type="email" required /></label>
                <label className="block text-sm font-semibold">Senha<input className="field mt-1" name="password" type="password" minLength={12} required /><span className="mt-1 block text-xs font-normal text-muted">Mínimo de 12 caracteres, com maiúscula, minúscula e número.</span></label>
              </>}
              <label htmlFor="user-role-select" className="block text-sm font-semibold">Perfil</label>
              <select
                id="user-role-select"
                aria-label="Perfil"
                className="field mt-1"
                name="roleCode"
                defaultValue={editing?.role.code ?? selectableRoles[0]?.code ?? 'TECHNICIAN'}
                onChange={(event) => {
                  const nextRole = event.target.value;
                  setSelectedRoleCode(nextRole);
                  if (nextRole !== 'MANAGER' && createTeamKind === 'manager') setCreateTeamKind('member');
                }}
              >
                {selectableRoles.map((role) => <option key={role.code} value={role.code}>{role.label}</option>)}
              </select>
              {!editing && (
                <section aria-label="Equipe e vínculo funcional" className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">Equipe e vínculo funcional</h3>
                    <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {createTeamId ? 'Vínculo ativo ao cadastrar' : 'Sem vínculo inicial'}
                    </span>
                  </div>
                  <p className="text-xs text-muted">
                    O perfil define as permissões do usuário; a equipe define seu vínculo organizacional.
                  </p>
                  <label className="block text-xs font-semibold">
                    Equipe
                    <select
                      aria-label="Equipe inicial"
                      className="field mt-1"
                      value={createTeamId}
                      onChange={(event) => setCreateTeamId(event.target.value)}
                    >
                      <option value="">Sem equipe (cadastrar sem vínculo)</option>
                      {activeTeams.map((team) => (
                        <option key={team.id} value={team.id}>{team.name}</option>
                      ))}
                    </select>
                  </label>
                  {createTeamId && (
                    <label className="block text-xs font-semibold">
                      Tipo de vínculo
                      <select
                        aria-label="Tipo de vínculo"
                        className="field mt-1"
                        value={createTeamKind}
                        onChange={(event) => setCreateTeamKind(event.target.value as 'member' | 'manager')}
                      >
                        <option value="member">Membro</option>
                        {selectedRoleCode === 'MANAGER' && <option value="manager">Gestor de equipe</option>}
                      </select>
                    </label>
                  )}
                </section>
              )}
              {editing && <label className="block text-sm font-semibold">Justificativa<textarea className="field mt-1" name="reason" minLength={5} required /></label>}
            </div>
            {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-danger">{error}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" className="action-secondary" disabled={busy} onClick={closeModals}>Cancelar</button>
              <button disabled={busy} className="action-primary">{busy ? 'Salvando…' : 'Salvar'}</button>
            </div>
          </form>
        </div>
      )}

      {managingTeams && (() => {
        const currentLinks = managingTeams.teamLinks?.active ?? [];
        const currentTeamIds = new Set(currentLinks.map((link) => link.teamId));
        const currentTeamLabel = currentLinks.length > 0
          ? currentLinks.map((link) => link.teamName).join(', ')
          : 'Sem equipe vinculada';
        const availableTargetTeams = activeTeams.filter((team) => !currentTeamIds.has(team.id));

        return (
          <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4 backdrop-blur-xs transition-opacity" role="dialog" aria-modal="true" aria-labelledby="change-team-title">
            <form onSubmit={submitTeamChange} className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xl transition-all">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-sky-50 via-blue-50/80 to-indigo-50/60 px-6 py-5">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-700 text-white shadow-sm">
                    <Users size={20} />
                  </div>
                  <div className="min-w-0">
                    <h2 id="change-team-title" className="text-lg font-bold tracking-tight text-brand-900">
                      Alterar equipe
                    </h2>
                    <p className="text-xs text-slate-600">
                      Atualize a equipe do usuário.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeModals}
                  disabled={busy}
                  className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/80 text-slate-500 transition-colors hover:bg-white hover:text-slate-800"
                  aria-label="Fechar"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-4 px-6 py-5">
                <label className="block text-xs font-semibold text-slate-800">
                  <span className="inline-flex items-center gap-1.5">
                    <Users size={14} className="text-brand-700" aria-hidden="true" />
                    Equipe atual
                  </span>
                  <input
                    aria-label="Equipe atual"
                    type="text"
                    readOnly
                    value={currentTeamLabel}
                    title={currentTeamLabel}
                    className="field mt-1.5 cursor-default border-slate-200 bg-slate-100 text-slate-700 focus:ring-0"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-800">
                  <span className="inline-flex items-center gap-1.5">
                    <ArrowLeftRight size={14} className="text-brand-700" aria-hidden="true" />
                    Nova equipe
                  </span>
                  <select
                    aria-label="Nova equipe"
                    autoFocus
                    required
                    disabled={busy}
                    value={transferTargetId}
                    onChange={(event) => setTransferTargetId(event.target.value)}
                    className="field mt-1.5 border-slate-300 bg-white font-medium text-slate-800 transition-colors hover:border-brand-400 focus:border-brand-600 focus:ring-2 focus:ring-brand-500/25"
                  >
                    <option value="">Selecione a nova equipe</option>
                    {availableTargetTeams.map((team) => (
                      <option key={team.id} value={team.id}>{team.name}</option>
                    ))}
                  </select>
                </label>

                {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-danger">{error}</p>}
              </div>

              <div className="flex justify-end gap-2.5 border-t border-slate-200 bg-slate-50/60 px-6 py-4">
                <button type="button" className="action-secondary" disabled={busy} onClick={closeModals}>
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy || !transferTargetId}
                  className="action-primary inline-flex items-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Check size={16} aria-hidden="true" />
                  {busy ? 'Salvando…' : 'Salvar alteração'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {resetting && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-slate-950/40 p-4" role="dialog" aria-modal="true" aria-labelledby="password-reset-title">
          <form onSubmit={submitReset} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-panel">
            <div className="flex items-center justify-between">
              <h2 id="password-reset-title" className="text-lg font-bold">Iniciar recuperação</h2>
              <button type="button" disabled={busy} onClick={closeModals} className="grid size-10 place-items-center rounded-lg hover:bg-background" aria-label="Fechar"><X size={19} /></button>
            </div>
            <p className="mt-3 text-sm text-muted">Ao confirmar, as sessões de <strong>{resetting.name}</strong> serão encerradas. O SEAF encaminhará as instruções ao e-mail institucional verificado do titular.</p>
            <div className="mt-5 space-y-4">
              <label className="block text-sm font-semibold">Justificativa<textarea className="field mt-1" name="reason" minLength={5} maxLength={1000} required autoFocus /></label>
            </div>
            {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-danger">{error}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" disabled={busy} className="action-secondary" onClick={closeModals}>Cancelar</button>
              <button disabled={busy} className="action-primary">{busy ? 'Encaminhando…' : 'Confirmar recuperação'}</button>
            </div>
          </form>
        </div>
      )}

      {changingStatus && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-slate-950/40 p-4" role="dialog" aria-modal="true" aria-labelledby="status-title">
          <form onSubmit={submitStatus} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-panel">
            <div className="flex items-center justify-between">
              <h2 id="status-title" className="text-lg font-bold">{changingStatus.isActive ? 'Inativar usuário' : 'Reativar usuário'}</h2>
              <button type="button" onClick={closeModals} disabled={busy} className="grid size-10 place-items-center rounded-lg hover:bg-background" aria-label="Fechar"><X size={19} /></button>
            </div>
            <p className="mt-3 text-sm text-muted">
              {changingStatus.isActive
                ? <>O usuário <strong>{changingStatus.name}</strong> não poderá entrar nem receber novas atribuições. Tarefas, histórico e vínculos serão preservados, e as sessões ativas serão encerradas.</>
                : <>O usuário <strong>{changingStatus.name}</strong> poderá voltar a entrar no sistema e receber atribuições.</>}
            </p>
            <label className="mt-5 block text-sm font-semibold">Justificativa<textarea className="field mt-1" name="reason" minLength={5} required autoFocus /></label>
            {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-danger">{error}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" className="action-secondary" onClick={closeModals} disabled={busy}>Cancelar</button>
              {statusResultUncertain && <button type="button" className="action-secondary" onClick={() => void verifyStatus()} disabled={busy}>{busy ? 'Verificando…' : 'Verificar situação atual'}</button>}
              <button disabled={busy} className="action-primary">{busy ? 'Salvando…' : changingStatus.isActive ? 'Inativar usuário' : 'Reativar usuário'}</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
