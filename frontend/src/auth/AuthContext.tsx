import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { SessionNotice } from './SessionNotice';
import { createSessionCoordination, expiryReason, isEligibleActivity, isWireTiming, localDeadlines, sessionWarning } from './session-coordination';
import type { Deadlines, EndReason, WireTiming } from './session-coordination';

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:3010/api/v1';
const coordination = createSessionCoordination(API);
type User = { id: string; name: string; role: { code: string; label?: string } };
type Features = { adminTaskCreation: boolean };
type Session = { status: 'loading' | 'authenticated' | 'anonymous'; sessionId: string | null; accessToken: string | null; user: User | null; features: Features };
type LoginData = { accessToken: string; expiresIn: number; user: User; features?: Partial<Features>; timing: WireTiming };
type UploadResponse = { ok: boolean; status: number; json: () => Promise<unknown> };
type UploadOptions = { headers?: Record<string, string>; onProgress?: (value: number) => void };
type ContextValue = Session & {
  login: (email: string, password: string) => Promise<LoginData>;
  logout: () => Promise<void>;
  request: (path: string, options?: RequestInit) => Promise<Response>;
  upload: (path: string, form: FormData, options?: UploadOptions) => Promise<UploadResponse>;
};
const empty: Session = { status: 'loading', sessionId: null, accessToken: null, user: null, features: { adminTaskCreation: false } };
const anonymous: Session = { ...empty, status: 'anonymous' };
const Context = createContext<ContextValue | null>(null);
const dataOf = (value: unknown) => value && typeof value === 'object' ? (value as { data?: unknown }).data : undefined;
type ErrorBody = { error?: { code?: string; message?: string } };
function isLogin(value: unknown): value is LoginData {
  if (!value || typeof value !== 'object') return false;
  const data = value as Partial<LoginData>;
  return typeof data.accessToken === 'string' && Number.isFinite(data.expiresIn) && !!data.user && isWireTiming(data.timing);
}
function endReason(body: unknown): EndReason | null {
  const code = (body as ErrorBody | null)?.error?.code;
  if (code === 'SESSION_IDLE_EXPIRED') return 'idle';
  if (code === 'SESSION_ABSOLUTE_EXPIRED') return 'absolute';
  return code === 'SESSION_ENDED' ? 'ended' : null;
}
const stoppedRequest = () => Response.json({ error: { code: 'SESSION_ENDED', message: 'Entre para continuar.' } }, { status: 401 });
const stoppedUpload = () => ({ ok: false, status: 401, json: async () => ({ error: { code: 'SESSION_ENDED' } }) });
const privateMediaPath = /^\/(?:images|task-uploads|tasks\/diligences\/inbox|tasks\/[^/]+\/(?:images|chat\/(?:messages|attachments)))(?:\/|\?|$)/i;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session>(empty);
  const [deadlines, setDeadlines] = useState<Deadlines | null>(null);
  const [notice, setNotice] = useState<EndReason | null>(null);
  const [warning, setWarning] = useState<'idle' | 'absolute' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [activityFailed, setActivityFailed] = useState(false);
  const current = useRef(empty);
  const timing = useRef<Deadlines | null>(null);
  const accessUntil = useRef(0);
  const generation = useRef(0);
  const lifetime = useRef(new AbortController());
  const inFlight = useRef<{ epoch: number; promise: Promise<LoginData | null> } | null>(null);
  const lastActivityAttempt = useRef(0);
  const activityInFlight = useRef(false);

  const end = useCallback((reason: EndReason | null, broadcast = true) => {
    const id = timing.current?.id;
    generation.current += 1;
    lifetime.current.abort();
    lifetime.current = new AbortController();
    timing.current = null;
    current.current = anonymous;
    accessUntil.current = 0;
    activityInFlight.current = false;
    setDeadlines(null);
    setSession(anonymous);
    setNotice(reason);
    setWarning(null);
    setConfirming(false);
    setActivityFailed(false);
    if (id && broadcast) coordination.publish({ kind: 'ended', id, reason: reason ?? 'ended' });
  }, []);

  const updateTiming = useCallback((next: Deadlines, broadcast: boolean) => {
    const prior = timing.current;
    if (prior?.id === next.id && prior.revision >= next.revision) return;
    timing.current = next;
    setDeadlines(next);
    setWarning(sessionWarning(next));
    if (broadcast) coordination.publish({ kind: 'timing', deadlines: next });
  }, []);

  const receive = useCallback((event: NonNullable<ReturnType<typeof coordination.read>>) => {
    if (event.kind === 'ended' && timing.current?.id === event.id) end(event.reason, false);
    if (event.kind === 'timing' && timing.current?.id === event.deadlines.id) updateTiming(event.deadlines, false);
  }, [end, updateTiming]);

  const active = useCallback(() => {
    const id = timing.current?.id;
    if (!id || current.current.status !== 'authenticated') return false;
    const remote = coordination.read(id);
    if (remote) receive(remote);
    if (!timing.current) return false;
    const reason = expiryReason(timing.current);
    if (reason) { end(reason); return false; }
    return true;
  }, [end, receive]);

  const apply = useCallback((data: LoginData, startedAt: number, epoch: number, fromLogin: boolean) => {
    if (epoch !== generation.current) return null;
    const next = localDeadlines(data.timing, startedAt);
    const remote = fromLogin ? null : coordination.read(next.id);
    if (remote?.kind === 'ended') { end(remote.reason, false); return null; }
    const latest = remote?.kind === 'timing' && remote.deadlines.revision >= next.revision ? remote.deadlines : next;
    const reason = expiryReason(latest);
    if (reason) { end(reason); return null; }
    if (timing.current?.id !== next.id) lastActivityAttempt.current = startedAt;
    accessUntil.current = startedAt + data.expiresIn * 1000;
    current.current = {
      status: 'authenticated', sessionId: next.id, accessToken: data.accessToken, user: data.user,
      features: { adminTaskCreation: data.features?.adminTaskCreation === true },
    };
    setSession(current.current);
    setNotice(null);
    updateTiming(latest, latest === next);
    return data;
  }, [end, updateTiming]);

  const refresh = useCallback((bootstrap = false) => {
    if (!bootstrap && !active()) return Promise.resolve(null);
    const epoch = generation.current;
    if (inFlight.current?.epoch === epoch) return inFlight.current.promise;
    const promise = coordination.lock(async () => {
      if (generation.current !== epoch || (!bootstrap && !active())) return null;
      const id = timing.current?.id;
      const startedAt = Date.now();
      const response = await fetch(`${API}/auth/refresh`, {
        method: 'POST', credentials: 'include', signal: lifetime.current.signal,
        ...(id && { headers: { 'x-seaf-session': id } }),
      });
      if (generation.current !== epoch) return null;
      const body: unknown = await response.json().catch(() => null);
      if (generation.current !== epoch) return null;
      if (!response.ok) {
        if (response.status === 401 || bootstrap) end(endReason(body) ?? (id ? 'ended' : null));
        return null;
      }
      const data = dataOf(body);
      if (!isLogin(data) || (id && data.timing.id !== id)) { end(id ? 'ended' : null); return null; }
      return apply(data, startedAt, epoch, false);
    }).catch(() => {
      if (bootstrap && generation.current === epoch) end(null, false);
      return null;
    }).finally(() => {
      if (inFlight.current?.promise === promise) inFlight.current = null;
    });
    inFlight.current = { epoch, promise };
    return promise;
  }, [active, apply, end]);

  useEffect(() => {
    const unsubscribe = coordination.subscribe(receive);
    void refresh(true);
    return () => {
      unsubscribe();
      generation.current += 1;
      lifetime.current.abort();
      lifetime.current = new AbortController();
    };
  }, [receive, refresh]);

  useEffect(() => {
    if (!deadlines) return;
    const deadline = Math.min(deadlines.idleAt, deadlines.absoluteAt);
    const check = () => {
      if (!active()) return;
      setWarning(sessionWarning(timing.current!));
    };
    const warningTimer = window.setTimeout(check, Math.max(0, deadline - deadlines.warning - Date.now()));
    const endTimer = window.setTimeout(check, Math.max(0, deadline - Date.now()));
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearTimeout(warningTimer);
      window.clearTimeout(endTimer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [active, deadlines]);

  const handleUnauthorized = useCallback(async (body: unknown, epoch: number) => {
    if (generation.current !== epoch) return false;
    const reason = endReason(body);
    if (reason) { end(reason); return false; }
    return Boolean(await refresh());
  }, [end, refresh]);

  const request = useCallback(async (path: string, options: RequestInit = {}) => {
    if (!active()) return stoppedRequest();
    const epoch = generation.current;
    const headers = new Headers(options.headers);
    const noStore = /^(GET|HEAD)$/i.test(options.method ?? 'GET') && privateMediaPath.test(path);
    if (!headers.has('content-type')) headers.set('content-type', 'application/json');
    const send = () => {
      headers.set('authorization', `Bearer ${current.current.accessToken}`);
      const signal = options.signal ? AbortSignal.any([options.signal, lifetime.current.signal]) : lifetime.current.signal;
      return fetch(`${API}${path}`, { ...options, ...(noStore && { cache: 'no-store' }), credentials: 'include', headers, signal });
    };
    const response = await send();
    if (noStore && (epoch !== generation.current || options.signal?.aborted)) return stoppedRequest();
    if (response.status !== 401) return response;
    if (await handleUnauthorized(await response.clone().json().catch(() => null), epoch) &&
        epoch === generation.current && active() && !options.signal?.aborted) {
      const retried = await send();
      if (noStore && (epoch !== generation.current || options.signal?.aborted)) return stoppedRequest();
      if (retried.status === 401) {
        const reason = endReason(await retried.clone().json().catch(() => null));
        if (epoch === generation.current) end(reason ?? 'ended');
      }
      return retried;
    }
    return response;
  }, [active, end, handleUnauthorized]);

  const upload = useCallback(async (path: string, form: FormData, { headers = {}, onProgress }: UploadOptions = {}) => {
    if (!active()) return stoppedUpload();
    const epoch = generation.current;
    const send = () => new Promise<UploadResponse>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const signal = lifetime.current.signal;
      const abort = () => xhr.abort();
      xhr.open('POST', `${API}${path}`);
      xhr.withCredentials = true;
      Object.entries(headers).forEach(([name, value]) => xhr.setRequestHeader(name, value));
      xhr.setRequestHeader('authorization', `Bearer ${current.current.accessToken}`);
      signal.addEventListener('abort', abort, { once: true });
      xhr.addEventListener('loadend', () => signal.removeEventListener('abort', abort));
      xhr.upload.addEventListener('progress', (event) => {
        if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
      });
      xhr.addEventListener('error', () => reject(new Error('Falha de rede durante o envio.')));
      xhr.addEventListener('abort', () => resolve(stoppedUpload()));
      xhr.addEventListener('load', () => resolve({
        ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status,
        json: async () => JSON.parse(xhr.responseText || '{}') as unknown,
      }));
      xhr.send(form);
    });
    const response = await send();
    if (response.status === 401 && await handleUnauthorized(await response.json().catch(() => null), epoch) &&
        epoch === generation.current && active()) {
      const retried = await send();
      if (retried.status === 401) {
        const reason = endReason(await retried.json().catch(() => null));
        if (epoch === generation.current) end(reason ?? 'ended');
      }
      return retried;
    }
    return response;
  }, [active, end, handleUnauthorized]);

  const recordActivity = useCallback(async (explicit = false) => {
    if (document.visibilityState !== 'visible' || !active() || activityInFlight.current) return;
    if (!explicit && Date.now() - lastActivityAttempt.current < timing.current!.activityInterval) return;
    const epoch = generation.current;
    lastActivityAttempt.current = Date.now();
    activityInFlight.current = true;
    if (explicit) { setConfirming(true); setActivityFailed(false); }
    try {
      if (accessUntil.current <= Date.now() && !await refresh()) {
        if (explicit && generation.current === epoch) setActivityFailed(true);
        return;
      }
      if (generation.current !== epoch || !active() || document.visibilityState !== 'visible') return;
      const startedAt = Date.now();
      const response = await fetch(`${API}/auth/activity`, {
        method: 'POST', credentials: 'include', signal: lifetime.current.signal,
        headers: { authorization: `Bearer ${current.current.accessToken}` },
      });
      const body: unknown = await response.json().catch(() => null);
      if (generation.current !== epoch) return;
      const reason = response.status === 401 ? endReason(body) : null;
      if (reason) { end(reason); return; }
      const data = dataOf(body) as { timing?: WireTiming } | undefined;
      if (response.ok && isWireTiming(data?.timing) && data.timing.id === timing.current?.id) {
        updateTiming(localDeadlines(data.timing, startedAt), true);
      } else if (explicit) setActivityFailed(true);
    } catch {
      if (explicit && generation.current === epoch) setActivityFailed(true);
    } finally {
      if (generation.current === epoch) {
        activityInFlight.current = false;
        if (explicit) setConfirming(false);
      }
    }
  }, [active, end, refresh, updateTiming]);

  useEffect(() => {
    if (session.status !== 'authenticated') return;
    const interaction = (event: Event) => {
      if (isEligibleActivity(event, document.visibilityState === 'visible')) void recordActivity();
    };
    document.addEventListener('pointerdown', interaction, true);
    document.addEventListener('keydown', interaction, true);
    return () => {
      document.removeEventListener('pointerdown', interaction, true);
      document.removeEventListener('keydown', interaction, true);
    };
  }, [recordActivity, session.status]);

  const login = async (email: string, password: string) => {
    const epoch = ++generation.current;
    lifetime.current.abort();
    lifetime.current = new AbortController();
    return coordination.lock(async () => {
      if (generation.current !== epoch) throw new Error('Autenticação interrompida.');
      const startedAt = Date.now();
      const response = await fetch(`${API}/auth/login`, {
        method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }),
        signal: lifetime.current.signal,
      });
      const body = await response.json() as ErrorBody;
      if (!response.ok) throw new Error(body.error?.message ?? 'Falha ao entrar.');
      const data = dataOf(body);
      if (!isLogin(data) || !apply(data, startedAt, epoch, true)) throw new Error('Resposta de autenticação inválida.');
      return data;
    });
  };
  const logout = async () => {
    const id = timing.current?.id;
    end(null);
    if (id) await coordination.lock(() => fetch(`${API}/auth/logout`, {
      method: 'POST', credentials: 'include', headers: { 'x-seaf-session': id },
    })).catch(() => {});
  };

  return <Context.Provider value={{ ...session, login, logout, request, upload }}>
    {children}
    <SessionNotice reason={notice} warning={warning} busy={confirming} failed={activityFailed} onContinue={() => void recordActivity(true)} />
  </Context.Provider>;
}
export const useAuth = () => { const context = useContext(Context); if (!context) throw new Error('useAuth deve ser usado dentro de AuthProvider.'); return context; };
