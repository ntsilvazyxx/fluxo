import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';
import { isEligibleActivity } from './session-coordination';

const now = Date.UTC(2026, 10, 27, 12);
const api = import.meta.env.VITE_API_URL ?? 'http://localhost:3010/api/v1';
const key = (id: string) => `seaf.session.${api}.${id}`;
const timing = (id: string, idle: number, absolute: number) => ({
  id, serverTime: Date.now(), idleExpiresAt: now + idle, absoluteExpiresAt: now + absolute,
  activityIntervalSeconds: 15, warningSeconds: 120,
});
const session = (id: string, idle = 900_000, absolute = 28_800_000) => Response.json({
  data: { accessToken: 'synthetic-access-token', expiresIn: 900, user: { id, name: 'Titular de teste', role: { code: 'TECHNICIAN' } }, timing: timing(id, idle, absolute) },
});
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

function Inspector({ name }: { name: string }) {
  const { status, request, logout } = useAuth();
  return <div>
    <span>{name} {status}</span>
    <button type="button" onClick={() => void request('/notifications')}>{name} consulta</button>
    <button type="button" onClick={() => void logout()}>{name} sair</button>
  </div>;
}

function mount(name = 'principal') {
  render(<AuthProvider><Inspector name={name} /></AuthProvider>);
}

async function settled() {
  await act(async () => { await Promise.resolve(); });
}

describe('inatividade, avisos e abas da sessão', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (name: string) => storage.get(name) ?? null,
      setItem: (name: string, value: string) => storage.set(name, value),
    });
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('polling, montagem e visibilidade não sinalizam atividade e param no prazo exato', async () => {
    const fetchMock = vi.fn(async (url: string) => url.endsWith('/auth/refresh') ? session('first') : Response.json({ data: [] }));
    vi.stubGlobal('fetch', fetchMock);
    mount();
    await settled();
    expect(screen.getByText('principal authenticated')).toBeInTheDocument();
    fireEvent(document, new Event('visibilitychange'));
    fireEvent.keyDown(document.body, { key: 'a' });
    for (const offset of [240_000, 240_000, 300_000]) {
      await advance(offset);
      fireEvent.click(screen.getByRole('button', { name: 'principal consulta' }));
      await settled();
    }
    expect(screen.getByRole('button', { name: 'Continuar sessão' })).toBeInTheDocument();
    await advance(119_999);
    expect(screen.getByText('principal authenticated')).toBeInTheDocument();
    await advance(1);
    expect(screen.getByText(/sessão encerrada por inatividade/i)).toBeInTheDocument();
    const calls = fetchMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'principal consulta' }));
    await settled();
    expect(fetchMock.mock.calls.length).toBe(calls);
    expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/auth/activity'))).toBe(false);
  });

  it('confirma o aviso enquanto vigente e preserva o teto absoluto', async () => {
    const fetchMock = vi.fn(async (url: string) => url.endsWith('/auth/activity')
      ? Response.json({ data: { timing: timing('first', 1680_000, 930_000) } })
      : session('first', 900_000, 930_000));
    vi.stubGlobal('fetch', fetchMock);
    mount();
    await settled();
    await advance(779_999);
    expect(screen.queryByRole('button', { name: 'Continuar sessão' })).toBeNull();
    await advance(1);
    fireEvent.click(screen.getByRole('button', { name: 'Continuar sessão' }));
    await settled();
    expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/activity'))).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Continuar sessão' })).toBeNull();
    await advance(30_000);
    expect(screen.getByText(/perto da duração máxima/)).toBeInTheDocument();
    await advance(120_000);
    expect(screen.getByText(/atingiu a duração máxima/)).toBeInTheDocument();
    expect(screen.getByText('principal anonymous')).toBeInTheDocument();
  });

  it('usa uma nova atividade da outra aba e encerra somente abas com o mesmo identificador', async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(async () => session('shared'))
      .mockImplementationOnce(async () => session('independent'));
    vi.stubGlobal('fetch', fetchMock);
    mount('compartilhada');
    await settled();
    mount('independente');
    await settled();
    const data = JSON.stringify({
      kind: 'timing',
      deadlines: { id: 'shared', idleAt: now + 1200_000, absoluteAt: now + 28_800_000, revision: now + 1200_000, activityInterval: 15000, warning: 120000 },
    });
    window.localStorage.setItem(key('shared'), data);
    fireEvent(window, new StorageEvent('storage', { key: key('shared'), newValue: data }));
    await advance(780_000);
    // Only the independent tab reaches its warning at this time.
    expect(screen.getAllByRole('button', { name: 'Continuar sessão' })).toHaveLength(1);
    const end = JSON.stringify({ kind: 'ended', id: 'shared', reason: 'ended' });
    window.localStorage.setItem(key('shared'), end);
    fireEvent(window, new StorageEvent('storage', { key: key('shared'), newValue: end }));
    expect(screen.getByText('compartilhada anonymous')).toBeInTheDocument();
    expect(screen.getByText('independente authenticated')).toBeInTheDocument();
    expect(window.localStorage.getItem(key('shared'))).not.toContain('synthetic-access-token');
  });

  it('serializa a renovação em duas abas usando a trava da origem', async () => {
    let queue: Promise<unknown> = Promise.resolve();
    const lock = vi.fn((_name: string, operation: () => Promise<unknown>) => {
      const result = queue.then(operation);
      queue = result.catch(() => {});
      return result;
    });
    const original = Object.getOwnPropertyDescriptor(navigator, 'locks');
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: lock } });
    try {
      let calls = 0;
      const fetchMock = vi.fn(async () => {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return session('shared');
      });
      vi.stubGlobal('fetch', fetchMock);
      mount('aba A');
      mount('aba B');
      await settled();
      expect(calls).toBe(1);
      await advance(20);
      expect(calls).toBe(2);
      await advance(20);
      expect(screen.getByText('aba A authenticated')).toBeInTheDocument();
      expect(screen.getByText('aba B authenticated')).toBeInTheDocument();
      expect(lock.mock.calls[0][0]).toBe(lock.mock.calls[1][0]);
    } finally {
      if (original) Object.defineProperty(navigator, 'locks', original);
      else Reflect.deleteProperty(navigator, 'locks');
    }
  });

  it('só classifica cliques e teclas não repetidas em aba visível', () => {
    expect(isEligibleActivity({ type: 'pointerdown', isTrusted: true } as Event, true)).toBe(true);
    expect(isEligibleActivity({ type: 'keydown', isTrusted: true, repeat: false } as KeyboardEvent, true)).toBe(true);
    expect(isEligibleActivity({ type: 'keydown', isTrusted: true, repeat: true } as KeyboardEvent, true)).toBe(false);
    expect(isEligibleActivity({ type: 'pointerdown', isTrusted: true } as Event, false)).toBe(false);
    expect(isEligibleActivity({ type: 'visibilitychange', isTrusted: true } as Event, true)).toBe(false);
  });

  it('uma resposta terminal do backend encerra a aba sem tentar refresh', async () => {
    const fetchMock = vi.fn(async (url: string) => url.endsWith('/auth/refresh')
      ? session('shared')
      : Response.json({ error: { code: 'SESSION_ENDED' } }, { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    mount();
    await settled();
    fireEvent.click(screen.getByRole('button', { name: 'principal consulta' }));
    await settled();
    expect(screen.getByText('principal anonymous')).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'))).toHaveLength(1);
  });
});
