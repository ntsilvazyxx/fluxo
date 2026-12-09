import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext.tsx';

type Version = { effectiveFrom: string | null; revision: number; status: string; startEvent: string; analysisDays: number;
  unit: string; fictional: boolean; validityLeadDays: number | null; reference: string; pendingDefinition: string | null;
  steps: { position: number; days: number; unit: string }[] };
type Action = { id: string; name: string; versions: Version[] };
type Category = { id: string; name: string; types: { id: string; name: string; actions: Action[] }[] };
export type ProcessInput = { actionId: string; validityEndsAt?: string };

export function TaskProcessFields({ onChange }: { onChange: (input: ProcessInput | undefined) => void }) {
  const { request } = useAuth();
  const [observedAt] = useState(() => Date.now());
  const [available, setAvailable] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [kind, setKind] = useState('common');
  const [categoryId, setCategoryId] = useState('');
  const [typeId, setTypeId] = useState('');
  const [actionId, setActionId] = useState('');
  const [validity, setValidity] = useState('');
  const category = categories.find((entry) => entry.id === categoryId);
  const type = category?.types.find((entry) => entry.id === typeId);
  const action = type?.actions.find((entry) => entry.id === actionId);
  const version = action?.versions.filter((rule) => rule.status === 'APPROVED' && !rule.pendingDefinition &&
    rule.fictional === (import.meta.env.VITE_FLUXO_ENV === 'HML') && Date.parse(rule.effectiveFrom ?? '') <= observedAt)
    .sort((a,b) => Date.parse(b.effectiveFrom ?? '') - Date.parse(a.effectiveFrom ?? ''))[0];

  useEffect(() => {
    let active = true;
    void request('/process-catalog').then(async (response) => {
      if (!response.ok) return;
      const body = await response.json();
      if (active && body.data?.available && Array.isArray(body.data.categories)) {
        setCategories(body.data.categories);
        setAvailable(true);
      }
    }).catch(() => undefined);
    return () => { active = false; };
  }, [request]);

  useEffect(() => {
    onChange(kind === 'process' ? { actionId, ...(validity && { validityEndsAt: new Date(validity).toISOString() }) } : undefined);
  }, [kind, actionId, validity, onChange]);

  if (!available) return null;
  return <fieldset className="space-y-2 rounded-lg border border-border p-3">
    <legend className="text-sm font-bold">Modalidade da tarefa</legend>
    <select className="field" aria-label="Modalidade da tarefa" value={kind} onChange={(event) => setKind(event.target.value)}>
      <option value="common">Tarefa administrativa comum</option>
      <option value="process">Tarefa vinculada a processo administrativo</option>
    </select>
    {kind === 'process' && <>
      <label className="block text-sm">Categoria<select className="field" value={categoryId} required onChange={(event) => { setCategoryId(event.target.value); setTypeId(''); setActionId(''); }}>
        <option value="">Selecione</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label className="block text-sm">Tipo de processo<select className="field" value={typeId} required disabled={!category} onChange={(event) => { setTypeId(event.target.value); setActionId(''); }}>
        <option value="">Selecione</option>{category?.types.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label className="block text-sm">Ação administrativa<select className="field" value={actionId} required disabled={!type} onChange={(event) => { setActionId(event.target.value); setValidity(''); }}>
        <option value="">Selecione</option>{type?.actions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      {action && !version && <p role="status" className="text-sm text-amber-800">A ação não tem regra vigente.</p>}
      {version && <dl className="text-sm">
        <dt className="font-semibold">Versão aplicável</dt><dd>{version.revision} · {version.reference}</dd>
        <dt className="font-semibold">Prazo de análise</dt><dd>{version.analysisDays} {version.unit === 'BUSINESS_DAYS' ? 'dias úteis' : 'dias corridos'}</dd>
        <dt className="font-semibold">Marco</dt><dd>{{ FORWARDED_TO_ANALYST: 'Encaminhamento ao analista', ANALYST_RECEIVED: 'Recebimento pelo analista', ANALYST_DISPATCHED: 'Envio pelo analista' }[version.startEvent]}</dd>
        <dt className="font-semibold">Diligências</dt><dd>{version.steps.length} etapas{version.steps.length ? ' · ' + version.steps.map((step) => step.days + (step.unit === 'BUSINESS_DAYS' ? ' dias úteis' : ' dias corridos')).join(', ') : ''}</dd>
      </dl>}
      {version?.validityLeadDays && <label className="block text-sm">Fim da vigência<input className="field" type="datetime-local" required value={validity} onChange={(event) => setValidity(event.target.value)} /></label>}
    </>}
  </fieldset>;
}
