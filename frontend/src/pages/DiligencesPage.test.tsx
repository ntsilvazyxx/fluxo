import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { DiligencesPage } from './DiligencesPage.tsx';

const { useAuth } = vi.hoisted(() => ({ useAuth: vi.fn() }));
vi.mock('../auth/AuthContext.tsx', () => ({ useAuth }));

const inboxPath = '/tasks/diligences/inbox';
const eventPath = '/tasks/task-origin/diligences/received/events';
const item = {
  id: 'received', taskId: 'task-origin', ordinal: 1, status: 'SENT', version: 3,
  team: 'Equipe de origem', sender: 'Remetente', sentAt: '2026-12-10T16:00:00Z',
  dueAt: '2026-12-11T16:00:00Z', days: 1, unit: 'BUSINESS_DAYS',
  description: 'Pedido de informações', attachments: [{ id: 'shared', originalName: 'pedido.pdf' }],
  canReceive: true, canRespond: true,
};
const response = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('permite confirmar e responder na caixa sem abrir a tarefa de origem', async () => {
  let current = { ...item };
  const submissions: Record<string, unknown>[] = [];
  const upload = vi.fn(async () => response({ id: 'staged-reply' }, 201));
  const request = vi.fn(async (path: string, options?: RequestInit) => {
    if (path === inboxPath) return response({ items: [current] });
    if (path === inboxPath + '/received') return response(current);
    if (path === eventPath) {
      const body = JSON.parse(String(options?.body));
      submissions.push(body);
      current = { ...current, canReceive: false,
        canRespond: body.kind === 'RECEIVE', status: body.kind === 'RECEIVE' ? 'WAITING_RESPONSE' : 'RESPONSE_RECORDED' };
      return response({ id: item.id, status: current.status });
    }
    throw new Error('Rota inesperada');
  });
  useAuth.mockReturnValue({ request, upload, user: { role: { code: 'TECHNICIAN' } } });
  render(<MemoryRouter initialEntries={['/diligencias?recebida=received']}><DiligencesPage /></MemoryRouter>);

  const confirm = await screen.findByRole('button', { name: 'Confirmar recebimento' });
  expect(screen.getByText('Equipe de origem · Remetente')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Baixar pedido.pdf' })).toBeInTheDocument();
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  fireEvent.click(confirm);
  await waitFor(() => expect(submissions[0]).toMatchObject({ kind: 'RECEIVE', expectedVersion: 3, stagedIds: [] }));
  fireEvent.click(await screen.findByRole('button', { name: 'Responder' }));
  fireEvent.change(screen.getByLabelText('Resposta'), { target: { value: 'Resposta da outra equipe' } });
  fireEvent.change(screen.getByLabelText('Referência oficial'), { target: { value: 'OF-123' } });
  const file = new File(['resposta'], 'resposta.pdf', { type: 'application/pdf' });
  fireEvent.change(screen.getByLabelText('Anexos da resposta'), { target: { files: [file] } });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar resposta' }));
  await waitFor(() => expect(submissions[1]).toMatchObject({
    kind: 'RESPOND', details: 'Resposta da outra equipe', officialReference: 'OF-123', stagedIds: ['staged-reply'],
  }));
  expect(upload).toHaveBeenCalledWith(inboxPath + '/received/staged', expect.any(FormData));
  expect(await screen.findByText(/Resposta registrada/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /encerrar/i })).not.toBeInTheDocument();
  expect(request.mock.calls.every(([path]) => [inboxPath, inboxPath + '/received', eventPath].includes(path))).toBe(true);
});

it('não mostra o histórico da tarefa quando o identificador recebido está fora do escopo', async () => {
  const request = vi.fn(async (path: string) => path === inboxPath ? response({ items: [] }) : response(null, 404));
  useAuth.mockReturnValue({ request, user: { role: { code: 'TECHNICIAN' } } });
  render(<MemoryRouter initialEntries={['/diligencias?recebida=de-outra-conta']}><DiligencesPage /></MemoryRouter>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Diligência indisponível para esta conta.');
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
