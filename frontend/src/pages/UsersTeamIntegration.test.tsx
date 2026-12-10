import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UsersPage } from './UsersPage.tsx';

const mockUseAuth = vi.fn();
vi.mock('../auth/AuthContext.tsx', () => ({ useAuth: () => mockUseAuth() }));

const adminUser = { id: 'admin-1', name: 'Nathan', email: 'nathan@seaf.gov.br', role: { code: 'ADMIN_MASTER', label: 'ADMIN_MASTER' } };
const teams = [
  { id: '11111111-1111-4111-8111-111111111111', name: 'Análise e Desenvolvimento de Sistemas', isActive: true },
  { id: '22222222-2222-4222-8222-222222222222', name: 'Gabinete do Secretário', isActive: true },
];

describe('UsersPage - Modal Alterar equipe simplificado', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('permite cadastrar usuário com equipe e envia teamId/teamLinkKind no POST /users', async () => {
    const calls: { path: string; options?: RequestInit }[] = [];
    const request = vi.fn(async (path: string, options?: RequestInit) => {
      calls.push({ path, options });
      if (path === '/users' && !options?.method) {
        return new Response(JSON.stringify({ data: { users: [] } }), { status: 200 });
      }
      if (path === '/teams') {
        return new Response(JSON.stringify({ data: { teams } }), { status: 200 });
      }
      if (path === '/users' && options?.method === 'POST') {
        return new Response(JSON.stringify({
          data: {
            user: {
              id: 'u-1', name: 'Maria Teste', email: 'maria@seaf.gov.br', isActive: true,
              role: { code: 'TECHNICIAN', label: 'Técnico' },
              teamLinks: {
                active: [{ id: 'l-1', kind: 'member', teamId: teams[0].id, teamName: teams[0].name, teamIsActive: true, startedAt: '2026-12-09T12:00:00Z', endedAt: null, isActive: true }],
                history: [],
              },
            },
          },
        }), { status: 201 });
      }
      return new Response('{}', { status: 404 });
    });
    mockUseAuth.mockReturnValue({ request, user: adminUser, logout: vi.fn() });

    render(<UsersPage />);
    await screen.findByText('Nenhum usuário encontrado.');

    fireEvent.click(screen.getByRole('button', { name: 'Novo usuário' }));
    expect(screen.getByRole('region', { name: 'Equipe e vínculo funcional' })).toBeTruthy();
    await screen.findByRole('option', { name: teams[0].name });

    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Maria Teste' } });
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'maria@seaf.gov.br' } });
    fireEvent.change(screen.getByLabelText(/^Senha/), { target: { value: 'SenhaForte123!' } });
    fireEvent.change(screen.getByLabelText('Equipe inicial'), { target: { value: teams[0].id } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => {
      const post = calls.find((c) => c.path === '/users' && c.options?.method === 'POST');
      expect(post).toBeTruthy();
      expect(JSON.parse(String(post!.options!.body))).toMatchObject({
        name: 'Maria Teste',
        teamId: teams[0].id,
        teamLinkKind: 'member',
      });
    });
  });

  it('exibe modal simplificado Alterar equipe, exclui equipe atual das opções, salva e atualiza listagem', async () => {
    const initialUser = {
      id: 'u-1', name: 'Yan', email: 'yan@seaf.gov.br', isActive: true,
      role: { code: 'TECHNICIAN', label: 'Técnico' },
      teamLinks: {
        active: [{ id: 'l-1', kind: 'member', teamId: teams[0].id, teamName: teams[0].name, teamIsActive: true, startedAt: '2026-12-09T12:00:00Z', endedAt: null, isActive: true }],
        history: [],
      },
    };
    const transferRequests: string[] = [];
    const request = vi.fn(async (path: string, options?: RequestInit) => {
      if (path === '/users') return new Response(JSON.stringify({ data: { users: [initialUser] } }), { status: 200 });
      if (path === '/teams') return new Response(JSON.stringify({ data: { teams } }), { status: 200 });
      if (path === '/users/u-1/team-transfer' && options?.method === 'POST') {
        transferRequests.push(String(options.body));
        return new Response(JSON.stringify({
          data: {
            user: {
              ...initialUser,
              teamLinks: {
                active: [{ id: 'l-2', kind: 'member', teamId: teams[1].id, teamName: teams[1].name, teamIsActive: true, startedAt: '2026-12-09T13:00:00Z', endedAt: null, isActive: true }],
                history: [{ id: 'l-1', kind: 'member', teamId: teams[0].id, teamName: teams[0].name, teamIsActive: true, startedAt: '2026-12-09T12:00:00Z', endedAt: '2026-12-09T13:00:00Z', isActive: false }],
              },
            },
          },
        }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    mockUseAuth.mockReturnValue({ request, user: adminUser, logout: vi.fn() });

    render(<UsersPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Equipes de Yan' }));

    await screen.findByText('Alterar equipe');
    expect(screen.getByText('Atualize a equipe do usuário.')).toBeTruthy();
    const currentInput = screen.getByLabelText('Equipe atual') as HTMLInputElement;
    expect(currentInput.readOnly).toBe(true);
    expect(currentInput.value).toBe(teams[0].name);

    const newTeamSelect = screen.getByLabelText('Nova equipe') as HTMLSelectElement;
    await screen.findByRole('option', { name: teams[1].name });
    expect(screen.queryByRole('option', { name: teams[0].name })).toBeNull();

    const saveBtn = screen.getByRole('button', { name: 'Salvar alteração' }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);

    fireEvent.change(newTeamSelect, { target: { value: teams[1].id } });
    expect(saveBtn.disabled).toBe(false);

    fireEvent.click(saveBtn);
    await waitFor(() => expect(transferRequests).toHaveLength(1));
    expect(JSON.parse(transferRequests[0])).toMatchObject({
      sourceLinkId: 'l-1',
      targetTeamId: teams[1].id,
      targetKind: 'member',
    });

    await screen.findByText('Equipe alterada com sucesso.');
    expect(screen.queryByText('Alterar equipe')).toBeNull();
    expect(screen.getByText(`${teams[1].name} · Membro`)).toBeTruthy();
  });

  it('fecha ao pressionar Escape sem alterar dados e mantém modal aberto em caso de erro', async () => {
    const initialUser = {
      id: 'u-1', name: 'Yan', email: 'yan@seaf.gov.br', isActive: true,
      role: { code: 'TECHNICIAN', label: 'Técnico' },
      teamLinks: {
        active: [{ id: 'l-1', kind: 'member', teamId: teams[0].id, teamName: teams[0].name, teamIsActive: true, startedAt: '2026-12-09T12:00:00Z', endedAt: null, isActive: true }],
        history: [],
      },
    };
    const request = vi.fn(async (path: string, options?: RequestInit) => {
      if (path === '/users') return new Response(JSON.stringify({ data: { users: [initialUser] } }), { status: 200 });
      if (path === '/teams') return new Response(JSON.stringify({ data: { teams } }), { status: 200 });
      if (path === '/users/u-1/team-transfer' && options?.method === 'POST') {
        return new Response(JSON.stringify({ error: { message: 'A equipe de destino está inativa.' } }), { status: 409 });
      }
      return new Response('{}', { status: 404 });
    });
    mockUseAuth.mockReturnValue({ request, user: adminUser, logout: vi.fn() });

    render(<UsersPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Equipes de Yan' }));
    await screen.findByRole('option', { name: teams[1].name });

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText('Alterar equipe')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Equipes de Yan' }));
    await screen.findByRole('option', { name: teams[1].name });
    fireEvent.change(screen.getByLabelText('Nova equipe'), { target: { value: teams[1].id } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alteração' }));

    await screen.findByText('A equipe de destino está inativa.');
    expect(screen.getByText('Alterar equipe')).toBeTruthy();
    expect((screen.getByLabelText('Nova equipe') as HTMLSelectElement).value).toBe(teams[1].id);
  });
});
