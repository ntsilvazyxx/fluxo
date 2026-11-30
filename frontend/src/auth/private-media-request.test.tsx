import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';

function loginResponse() {
  const now = Date.now();
  return Response.json({
    data: {
      accessToken: 'synthetic-access-token',
      expiresIn: 900,
      user: { id: 'synthetic-user', name: 'Titular de teste', role: { code: 'TECHNICIAN' } },
      timing: {
        id: 'synthetic-media-session', serverTime: now,
        idleExpiresAt: now + 900_000, absoluteExpiresAt: now + 28_800_000,
        activityIntervalSeconds: 15, warningSeconds: 120,
      },
    },
  });
}

beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => storage.get(name) ?? null,
    setItem: (name: string, value: string) => storage.set(name, value),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('força no-store no GET e HEAD privados, inclusive após refresh, e preserva outras leituras', async () => {
  const fetchMock = vi.fn<(url: string, options: RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(loginResponse())
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(loginResponse())
    .mockImplementation(async () => Response.json({ data: [] }));
  vi.stubGlobal('fetch', fetchMock);
  const { result } = renderHook(useAuth, { wrapper: AuthProvider });
  await waitFor(() => expect(result.current.status).toBe('authenticated'));

  await act(async () => {
    await result.current.request('/tasks/task-1/images?cycle=1', { cache: 'force-cache' });
    await result.current.request('/task-uploads/tasks/task-1', { method: 'HEAD' });
    await result.current.request('/notifications');
  });

  const reads = fetchMock.mock.calls.filter(([url]) => !url.endsWith('/auth/refresh'));
  expect(reads.map(([, options]) => options.cache)).toEqual(['no-store', 'no-store', 'no-store', undefined]);
  expect(reads[2][1].method).toBe('HEAD');
  expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'))).toHaveLength(2);
});

it('descarta resposta privada tardia quando a sessão foi encerrada, mesmo se fetch ignorar o abort', async () => {
  let complete!: (response: Response) => void;
  const delayed = new Promise<Response>((resolve) => { complete = resolve; });
  const fetchMock = vi.fn<(url: string, options: RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(loginResponse())
    .mockReturnValueOnce(delayed)
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetchMock);
  const { result } = renderHook(useAuth, { wrapper: AuthProvider });
  await waitFor(() => expect(result.current.status).toBe('authenticated'));

  const reading = result.current.request('/images/image-1/content');
  await act(async () => { await result.current.logout(); });
  expect(fetchMock.mock.calls[1][1].signal?.aborted).toBe(true);
  complete(new Response('synthetic bytes'));
  const response = await reading;
  expect(response.status).toBe(401);
  await expect(response.json()).resolves.toMatchObject({ error: { code: 'SESSION_ENDED' } });
});
