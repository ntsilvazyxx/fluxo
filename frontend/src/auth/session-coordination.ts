export type EndReason = 'idle' | 'absolute' | 'ended';
export type WireTiming = {
  id: string;
  serverTime: number;
  idleExpiresAt: number;
  absoluteExpiresAt: number;
  activityIntervalSeconds: number;
  warningSeconds: number;
};
export type Deadlines = {
  id: string;
  idleAt: number;
  absoluteAt: number;
  revision: number;
  activityInterval: number;
  warning: number;
};
type SessionEvent =
  | { kind: 'timing'; deadlines: Deadlines }
  | { kind: 'ended'; id: string; reason: EndReason };

export function isWireTiming(value: unknown): value is WireTiming {
  if (!value || typeof value !== 'object') return false;
  const data = value as Record<string, unknown>;
  return typeof data.id === 'string' &&
    ['serverTime', 'idleExpiresAt', 'absoluteExpiresAt', 'activityIntervalSeconds', 'warningSeconds']
      .every((key) => typeof data[key] === 'number' && Number.isFinite(data[key]));
}

export function localDeadlines(timing: WireTiming, startedAt: number): Deadlines {
  return {
    id: timing.id,
    idleAt: startedAt + timing.idleExpiresAt - timing.serverTime,
    absoluteAt: startedAt + timing.absoluteExpiresAt - timing.serverTime,
    revision: timing.idleExpiresAt,
    activityInterval: timing.activityIntervalSeconds * 1000,
    warning: timing.warningSeconds * 1000,
  };
}

export function expiryReason(deadlines: Deadlines, now = Date.now()): EndReason | null {
  if (now >= deadlines.absoluteAt) return 'absolute';
  return now >= deadlines.idleAt ? 'idle' : null;
}

export function sessionWarning(deadlines: Deadlines, now = Date.now()) {
  const absolute = deadlines.absoluteAt <= deadlines.idleAt;
  const first = Math.min(deadlines.absoluteAt, deadlines.idleAt);
  return now >= first - deadlines.warning && now < first ? (absolute ? 'absolute' : 'idle') : null;
}

export function isEligibleActivity(event: Event, visible: boolean) {
  if (!visible || !event.isTrusted) return false;
  if (event.target instanceof Element && event.target.closest('[data-session-continue]')) return false;
  return event.type === 'pointerdown' || (event.type === 'keydown' && !(event as KeyboardEvent).repeat);
}

export function createSessionCoordination(api: string) {
  const prefix = `seaf.session.${api}.`;
  function decode(value: string | null): SessionEvent | null {
    try { return value ? JSON.parse(value) as SessionEvent : null; }
    catch { return null; }
  }
  return {
    async lock<T>(operation: () => Promise<T>): Promise<T> {
      if (navigator.locks) return await navigator.locks.request(prefix + 'cookie', operation);
      return operation();
    },
    publish(event: SessionEvent) {
      const id = event.kind === 'timing' ? event.deadlines.id : event.id;
      try {
        const key = prefix + id;
        const previous = decode(window.localStorage.getItem(key));
        if (event.kind === 'timing' && (previous?.kind === 'ended' ||
            (previous?.kind === 'timing' && previous.deadlines.revision > event.deadlines.revision))) return;
        window.localStorage.setItem(key, JSON.stringify(event));
      }
      catch { /* Server deadlines still apply when browser storage is unavailable. */ }
    },
    read(id: string) {
      try { return decode(window.localStorage.getItem(prefix + id)); }
      catch { return null; }
    },
    subscribe(listener: (event: SessionEvent) => void) {
      const onStorage = (event: StorageEvent) => {
        if (!event.key?.startsWith(prefix)) return;
        const message = decode(event.newValue);
        if (message) listener(message);
      };
      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    },
  };
}
