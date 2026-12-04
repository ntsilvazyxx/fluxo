import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext.tsx';

type Named = { id: string; name: string };
type Step = { days: number | null; unit: string; position?: number };
type Rule = { id: string; revision: number; status: string; analysisDays: number | null; unit: string; startEvent: string; reference: string; pendingDefinition: string | null; fictional: boolean; effectiveFrom: string | null; steps: Step[] };
type Action = Named & { versions: Rule[] };
type ProcessType = Named & { actions: Action[] };
type Category = Named & { types: ProcessType[] };
const units = ['BUSINESS_DAYS', 'CALENDAR_DAYS'];
const unitLabel = (unit: string) => unit === units[0] ? 'dias úteis' : 'dias corridos';
const stateLabel = (rule: Rule, current: string | undefined, observedAt: number) => {
  if (rule.status === 'APPROVED') {
    return Date.parse(rule.effectiveFrom ?? '') > observedAt ? 'Aprovada com vigência futura'
      : rule.id === current ? 'Vigente em homologação' : 'Substituída';
  }
  return ({ DRAFT: 'Rascunho', PENDING: 'Pendente de aprovação', INACTIVE: 'Inativada' })[rule.status] ?? rule.status;
};

export function ProcessCatalogPage() {
  const { request, user } = useAuth();
  const [observedAt] = useState(() => Date.now());
  const [categories, setCategories] = useState<Category[]>([]);
  const [ready, setReady] = useState<boolean>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [typeId, setTypeId] = useState('');
  const [actionId, setActionId] = useState('');
  const [stepCount, setStepCount] = useState(0);
  const [transitionId, setTransitionId] = useState('');
  const [comparison, setComparison] = useState<string[]>([]);
  const secretary = user.role.code === 'SECRETARY';
  const category = categories.find((entry) => entry.id === categoryId);
  const type = category?.types.find((entry) => entry.id === typeId);
  const action = type?.actions.find((entry) => entry.id === actionId);
  const current = action?.versions.filter((rule) => rule.status === 'APPROVED' &&
    Date.parse(rule.effectiveFrom ?? '') <= observedAt).sort((a,b) =>
    Date.parse(b.effectiveFrom ?? '') - Date.parse(a.effectiveFrom ?? ''))[0]?.id;

  const fetchCatalog = useCallback(async () => {
    const response = await request('/process-catalog');
    if (!response.ok) throw new Error('Não foi possível consultar o catálogo.');
    return (await response.json()).data as { available: boolean; categories: Category[] };
  }, [request]);

  useEffect(() => {
    let active = true;
    void fetchCatalog().then((data) => {
      if (active) { setCategories(data.categories); setReady(data.available); }
    }).catch(() => { if (active) setError('Não foi possível consultar o catálogo.'); });
    return () => { active = false; };
  }, [fetchCatalog]);

  async function save(path: string, payload: Record<string, unknown>, form: HTMLFormElement) {
    setBusy(true); setError('');
    try {
      const response = await request('/process-catalog' + path, {
        method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? 'Não foi possível salvar.');
      setCategories((await fetchCatalog()).categories);
      form.reset();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); }
    finally { setBusy(false); }
  }

  function nameForm(path: string, label: string, parent?: Record<string, string>) {
    return <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
      event.preventDefault();
      const form = event.currentTarget;
      void save(path, { ...parent, name: new FormData(form).get('name') }, form);
    }}>
      <label className="flex-1 text-sm">{label}<input name="name" className="field" required minLength={3} maxLength={160} /></label>
      <button className="action-secondary" disabled={busy} type="submit">Cadastrar</button>
    </form>;
  }

  return <main className="mx-auto max-w-5xl space-y-4">
    <h1 className="seaf-page-title">Configuração de Processos e Prazos</h1>
    {error && <p role="alert" className="text-danger">{error}</p>}
    {ready === undefined && !error && <p role="status">Carregando catálogo…</p>}
    {ready === false && <p>O catálogo estará disponível após a migração aprovada.</p>}
    {ready && <>
      <section className="grid gap-3 rounded-xl border border-border bg-white p-4 sm:grid-cols-3" aria-label="Classificação">
        <label>Categoria<select className="field" value={categoryId} onChange={(event) => { setCategoryId(event.target.value); setTypeId(''); setActionId(''); }}>
          <option value="">Selecione</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>Tipo de processo<select className="field" value={typeId} disabled={!category} onChange={(event) => { setTypeId(event.target.value); setActionId(''); }}>
          <option value="">Selecione</option>{category?.types.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>Ação administrativa<select className="field" value={actionId} disabled={!type} onChange={(event) => { setActionId(event.target.value); setComparison([]); }}>
          <option value="">Selecione</option>{type?.actions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        {secretary && nameForm('/categories', 'Nova categoria')}
        {secretary && category && nameForm('/types', 'Novo tipo de processo', { categoryId })}
        {secretary && type && nameForm('/actions', 'Nova ação administrativa', { processTypeId: typeId })}
      </section>
      {action && <section className="space-y-3 rounded-xl border border-border bg-white p-4">
        <h2 className="font-bold">Versões de {action.name}</h2>
        {!action.versions.length && <p>Nenhuma versão cadastrada.</p>}
        {action.versions.map((rule) => <article key={rule.id} className="space-y-2 rounded-lg border border-border p-3 text-sm">
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={comparison.includes(rule.id)}
            disabled={comparison.length >= 2 && !comparison.includes(rule.id)}
            onChange={(event) => setComparison((old) => event.target.checked ? [...old, rule.id] : old.filter((id) => id !== rule.id))} />
            Versão {rule.revision} · {stateLabel(rule,current,observedAt)}{rule.fictional ? ' · Fictícia' : ''}
          </label>
          <p>Prazo: {rule.analysisDays ?? 'Indefinido'} {unitLabel(rule.unit)} · Referência: {rule.reference}</p>
          {rule.pendingDefinition && <p className="text-amber-800">{rule.pendingDefinition}</p>}
          {secretary && ['DRAFT','PENDING'].includes(rule.status) && <button className="action-secondary" type="button" onClick={() => setTransitionId(rule.id)}>Alterar estado</button>}
          {transitionId === rule.id && <form className="space-y-2" onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const fields = new FormData(form);
            const datetime = String(fields.get('effectiveFrom') ?? '');
            void save('/versions/' + rule.id + '/transition', { action: fields.get('action'), reason: fields.get('reason'),
              ...(datetime && { effectiveFrom: new Date(datetime).toISOString() }) }, form);
          }}>
            <label className="block">Operação<select className="field" name="action">
              {rule.status === 'DRAFT' && <option value="SUBMIT">Enviar para aprovação</option>}
              {rule.status === 'PENDING' && rule.fictional && <option value="APPROVE_FICTIONAL">Aprovar somente para homologação</option>}
              <option value="INACTIVATE">Inativar</option>
            </select></label>
            <label className="block">Início de vigência<input className="field" type="datetime-local" name="effectiveFrom" /></label>
            <label className="block">Justificativa<textarea className="field" name="reason" required minLength={5} /></label>
            <button disabled={busy} className="action-primary" type="submit">Confirmar</button>
          </form>}
        </article>)}
        {comparison.length === 2 && <div className="grid gap-3 sm:grid-cols-2" aria-label="Comparação de versões">
          {action.versions.filter((rule) => comparison.includes(rule.id)).map((rule) => <div key={rule.id} className="rounded-lg border border-border p-3 text-sm">
            <p className="font-bold">Versão {rule.revision}</p>
            <p>{rule.analysisDays ?? 'Indefinido'} {unitLabel(rule.unit)}</p>
            <p>Marco: {rule.startEvent}</p>
            <ol>{rule.steps.map((step, idx) => <li key={idx}>Diligência {idx + 1}: {step.days ?? 'Indefinido'} {unitLabel(step.unit)}</li>)}</ol>
          </div>)}
        </div>}
        {secretary && <form className="grid gap-3 sm:grid-cols-2" aria-label="Nova versão" onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const fields = new FormData(form);
          const number = (key: string) => fields.get(key) ? Number(fields.get(key)) : null;
          void save('/versions', {
            actionId, analysisDays: number('analysisDays'), unit: fields.get('unit'), startEvent: fields.get('startEvent'),
            reference: fields.get('reference'), justification: fields.get('justification'), pendingDefinition: fields.get('pendingDefinition') || null,
            transitionNotes: fields.get('transitionNotes') || null, suspendOnDispatch: fields.has('suspend'),
            timeoutPolicy: fields.get('timeoutPolicy'), noticeBeforeDays: number('notice') ?? 0, extensionLimit: number('extensionLimit') ?? 0,
            extensionDays: number('extensionDays'), validityLeadDays: number('validityLeadDays'), fictional: fields.has('fictional'),
            steps: Array.from({ length: stepCount }, (_, idx) => ({ days: number('step-' + idx), unit: fields.get('unit-' + idx) })),
          }, form);
        }}>
          <h3 className="font-semibold sm:col-span-2">Nova versão</h3>
          <label>Prazo de análise<input className="field" name="analysisDays" type="number" min={1} max={3660} /></label>
          <label>Unidade<select className="field" name="unit">{units.map((unit) => <option key={unit} value={unit}>{unitLabel(unit)}</option>)}</select></label>
          <label>Marco inicial<select className="field" name="startEvent">
            <option value="FORWARDED_TO_ANALYST">Encaminhamento ao analista</option><option value="ANALYST_RECEIVED">Recebimento pelo analista</option><option value="ANALYST_DISPATCHED">Envio pelo analista</option>
          </select></label>
          <label>Regra de vencimento<select className="field" name="timeoutPolicy">
            <option value="RESUME_AT_DEADLINE">Retomar no vencimento</option><option value="RESUME_ON_CLOSE">Retomar no encerramento</option>
          </select></label>
          <label>Referência normativa<input className="field" name="reference" maxLength={255} required /></label>
          <label>Justificativa<input className="field" name="justification" minLength={5} maxLength={4000} required /></label>
          <label>Pendências<input className="field" name="pendingDefinition" maxLength={4000} /></label>
          <label>Disposições de transição<input className="field" name="transitionNotes" maxLength={4000} /></label>
          <label>Limite de prorrogações<input className="field" name="extensionLimit" type="number" min={0} max={30} /></label>
          <label>Dias por prorrogação<input className="field" name="extensionDays" type="number" min={1} max={3660} /></label>
          <label>Antecedência do aviso<input className="field" name="notice" type="number" min={0} max={365} /></label>
          <label>Antecedência do fim da vigência<input className="field" name="validityLeadDays" type="number" min={1} max={3660} /></label>
          <label><input type="checkbox" name="fictional" defaultChecked /> Apenas referência fictícia</label>
          <label><input type="checkbox" name="suspend" /> Suspender após envio oficial</label>
          <fieldset className="space-y-2 sm:col-span-2">
            <legend>Sequência de diligências</legend>
            {Array.from({ length: stepCount }, (_, idx) => <div key={idx} className="grid gap-2 sm:grid-cols-2">
              <label>Prazo da diligência {idx + 1}<input className="field" type="number" name={'step-' + idx} min={1} max={3660} /></label>
              <label>Unidade<select className="field" name={'unit-' + idx}>{units.map((unit) => <option key={unit} value={unit}>{unitLabel(unit)}</option>)}</select></label>
            </div>)}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="action-secondary" disabled={stepCount >= 30} onClick={() => setStepCount((n) => n + 1)}>Adicionar etapa</button>
              <button type="button" className="action-secondary" disabled={!stepCount} onClick={() => setStepCount((n) => n - 1)}>Remover última etapa</button>
            </div>
          </fieldset>
          <button type="submit" disabled={busy} className="action-primary">{busy ? 'Salvando…' : 'Criar rascunho'}</button>
        </form>}
      </section>}
    </>}
  </main>;
}
