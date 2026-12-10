import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TaskDiligencesPanel } from './TaskDiligencesPanel.tsx';

const mockUseAuth = vi.fn();
vi.mock('../auth/AuthContext.tsx', () => ({ useAuth: () => mockUseAuth() }));

describe('TaskDiligencesPanel - envio direto e popup de confirmação', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('exibe popup de confirmação antes de enviar diligência diretamente com sendImmediately: true', async () => {
    const posts: string[] = [];
    const baseData = {
      applicable: true,
      version: 1,
      canDraft: true,
      canSend: true,
      canWork: false,
      max: 3,
      used: 0,
      recipients: [{ id: 'u-yan', name: 'Yan' }],
      ruleSet: {
        id: 'rule-1',
        name: 'Padrão operacional (7 / 5 / 3 dias úteis)',
        version: 1,
        suspendOnDispatch: true,
        timeoutPolicy: 'RESUME_ON_CLOSE',
        nextStep: { position: 1, days: 7, unit: 'BUSINESS_DAYS' },
        lockedToCycle: false,
      },
      balance: { remaining: 2, suspended: false, projectedDeadline: '2026-12-10T12:00:00Z' },
      items: [],
    };
    const sentData = {
      ...baseData,
      used: 1,
      canDraft: false,
      items: [{
        id: 'dil-1',
        ordinal: 1,
        current: true,
        status: 'SENT',
        recipientType: 'INTERNAL',
        recipientName: 'Yan',
        recipientEmail: null,
        dueAt: '2026-12-18T12:00:00Z',
        overdue: false,
        receivedAt: null,
        days: 7,
        unit: 'BUSINESS_DAYS',
        events: [{
          id: 'ev-1',
          kind: 'SEND',
          details: 'Solicitação de informações complementares',
          officialReference: null,
          occurredAt: '2026-12-09T13:00:00Z',
          actor: { name: 'Nathan' },
          attachments: [],
        }],
      }],
    };

    const request = vi.fn(async (path: string, options?: RequestInit) => {
      if (path === '/tasks/task-1/diligences' && !options?.method) {
        return new Response(JSON.stringify({ data: posts.length ? sentData : baseData }), { status: 200 });
      }
      if (path === '/tasks/task-1/diligences' && options?.method === 'POST') {
        posts.push(String(options.body));
        return new Response(JSON.stringify({ data: { id: 'dil-1', status: 'SENT' } }), { status: 201 });
      }
      return new Response('{}', { status: 404 });
    });

    mockUseAuth.mockReturnValue({ request, upload: vi.fn() });
    render(<TaskDiligencesPanel taskId="task-1" version={1} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Abrir diligência' }));
    fireEvent.change(screen.getByLabelText('Tipo de destinatário'), { target: { value: 'INTERNAL' } });
    fireEvent.change(screen.getByLabelText('Destinatário'), { target: { value: 'u-yan' } });
    fireEvent.change(screen.getByLabelText('Motivo e descrição'), { target: { value: 'Solicitação de informações complementares' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar diligência' }));

    await screen.findByText('Confirmar abertura e envio da diligência');
    expect(posts).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar e enviar' }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(JSON.parse(posts[0])).toMatchObject({
      recipientType: 'INTERNAL',
      recipientId: 'u-yan',
      recipientName: 'Yan',
      sendImmediately: true,
    });
    await screen.findByText('Enviada');
    expect(screen.getByText('Interno')).toBeTruthy();
  });
});
