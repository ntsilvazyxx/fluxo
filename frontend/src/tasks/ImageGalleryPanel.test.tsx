import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  request: vi.fn(), upload: vi.fn(), status: 'authenticated',
  sessionId: 'first-session', user: { id: 'first-user' },
}));
vi.mock('../auth/AuthContext.tsx', () => ({ useAuth: () => auth }));

import { ImageGalleryPanel } from './ImageGalleryPanel.tsx';

const photo = (id: string, name: string) => ({
  id, originalName: `${id}.png`, uploadedBy: { name }, isCurrentCycle: true, canDelete: false,
  cycleNumber: 1, createdAt: '2026-11-26T10:00:00.000Z', verificationStatus: 'VERIFIED',
});
const listing = (...images: ReturnType<typeof photo>[]) => Response.json({
  data: { images, permissions: { canUpload: true, maxActiveImages: 10 } },
});
const body = () => new Blob(['synthetic bytes'], { type: 'image/png' });
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => { resolve = complete; });
  return { promise, resolve };
}
function pageEvent(name: 'pagehide' | 'pageshow') {
  const event = new Event(name);
  Object.defineProperty(event, 'persisted', { value: true });
  fireEvent(window, event);
}

describe('galeria de imagens', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  beforeEach(() => {
    auth.status = 'authenticated';
    auth.sessionId = 'first-session';
    auth.user = { id: 'first-user' };
    auth.request.mockReset();
    auth.upload.mockReset();
    auth.request.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: { images: [], permissions: { canUpload: true, maxActiveImages: 10 } },
      }),
    });
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn((file?: any) => (file?.name ? `blob:${file.name}` : 'blob:preview')),
      revokeObjectURL: vi.fn(),
    });
  });

  it('inicia recolhida por padrão exibindo contagem e botão de expandir', async () => {
    render(<ImageGalleryPanel taskId="task-1" cycleVersion={3} />);

    // Título compacto presente
    expect(screen.getByText(/Imagens da tarefa \(0\)/i)).toBeInTheDocument();

    // Botão de alternância com estado recolhido
    const toggleButton = screen.getByRole('button', { name: /Expandir imagens da tarefa/i });
    expect(toggleButton).toHaveAttribute('aria-expanded', 'false');
    expect(toggleButton).toHaveTextContent('Expandir');

    // Conteúdo interno recolhido
    expect(screen.queryByText('Nenhuma imagem anexada.')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Selecionar imagens/i)).not.toBeInTheDocument();
  });

  it('expande e recolhe ao clicar no botão de controle', async () => {
    render(<ImageGalleryPanel taskId="task-1" cycleVersion={3} />);

    const toggleButton = screen.getByRole('button', { name: /Expandir imagens da tarefa/i });
    fireEvent.click(toggleButton);

    // Agora está expandido
    expect(toggleButton).toHaveAttribute('aria-expanded', 'true');
    expect(toggleButton).toHaveTextContent('Recolher');
    expect(await screen.findByText('Nenhuma imagem anexada.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Selecionar imagens/i)).toBeInTheDocument();

    // Clicar novamente recolhe
    fireEvent.click(toggleButton);
    expect(toggleButton).toHaveAttribute('aria-expanded', 'false');
    expect(toggleButton).toHaveTextContent('Expandir');
    expect(screen.queryByText('Nenhuma imagem anexada.')).not.toBeInTheDocument();
  });

  it('expande e recolhe ao clicar no cabeçalho interativo', async () => {
    render(<ImageGalleryPanel taskId="task-1" cycleVersion={3} />);

    const header = screen.getByText(/Imagens da tarefa \(0\)/i).closest('[role="button"]')!;
    fireEvent.click(header);

    expect(await screen.findByText('Nenhuma imagem anexada.')).toBeInTheDocument();

    fireEvent.click(header);
    expect(screen.queryByText('Nenhuma imagem anexada.')).not.toBeInTheDocument();
  });

  it('exibe contagem correta e badge do ciclo quando há imagens', async () => {
    auth.request.mockImplementation(async (url: string) => {
      if (url === '/tasks/task-1/images') {
        return {
          ok: true,
          json: async () => ({
            data: {
              images: [
                {
                  id: 'img-1',
                  originalName: 'foto1.jpg',
                  isCurrentCycle: true,
                  cycleNumber: 1,
                  createdAt: '2026-11-18T10:00:00.000Z',
                  uploadedBy: { name: 'Maria Souza' },
                  canDelete: false,
                },
                {
                  id: 'img-2',
                  originalName: 'foto2.png',
                  isCurrentCycle: true,
                  cycleNumber: 1,
                  createdAt: '2026-11-18T10:05:00.000Z',
                  uploadedBy: { name: 'Maria Souza' },
                  canDelete: true,
                },
              ],
              permissions: { canUpload: true, maxActiveImages: 10 },
            },
          }),
        };
      }
      if (url.includes('/content')) {
        return {
          ok: true,
          blob: async () => new Blob(['fake image data'], { type: 'image/jpeg' }),
        };
      }
      return { ok: true, json: async () => ({}) };
    });

    render(<ImageGalleryPanel taskId="task-1" cycleVersion={1} />);

    expect(await screen.findByText(/Imagens da tarefa \(2\)/i)).toBeInTheDocument();
    expect(screen.getByText('2/10 no ciclo')).toBeInTheDocument();
  });

  it('permite abrir imagem ampliada (lightbox) e fechar com Escape', async () => {
    auth.request.mockImplementation(async (url: string) => {
      if (url === '/tasks/task-1/images') {
        return {
          ok: true,
          json: async () => ({
            data: {
              images: [
                {
                  id: 'img-1',
                  originalName: 'foto1.jpg',
                  isCurrentCycle: true,
                  cycleNumber: 1,
                  createdAt: '2026-11-18T10:00:00.000Z',
                  uploadedBy: { name: 'Maria Souza' },
                  canDelete: false,
                },
              ],
              permissions: { canUpload: true, maxActiveImages: 10 },
            },
          }),
        };
      }
      if (url.includes('/content')) {
        return {
          ok: true,
          blob: async () => new Blob(['fake image data'], { type: 'image/jpeg' }),
        };
      }
      return { ok: true, json: async () => ({}) };
    });

    render(<ImageGalleryPanel taskId="task-1" cycleVersion={1} initialExpanded={true} />);

    const thumbnailBtn = await screen.findByRole('button', { name: /Ampliar imagem/i });
    fireEvent.click(thumbnailBtn);

    const dialog = screen.getByRole('dialog', { name: /Visualização ampliada/i });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Baixar imagem ampliada/i })).toBeInTheDocument();

    // Fechar com Escape
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Visualização ampliada/i })).not.toBeInTheDocument();
  });

  it('apresenta a área protegida e a pré-visualização antes do envio quando expandida', async () => {
    render(<ImageGalleryPanel taskId="task-1" cycleVersion={3} initialExpanded={true} />);
    await screen.findByText('Nenhuma imagem anexada.');
    const input = screen.getByLabelText(/Selecionar imagens/i);
    fireEvent.change(input, { target: { files: [new File(['png'], 'evidencia.png', { type: 'image/png' })] } });
    expect(screen.getByAltText('Pré-visualização de evidencia.png')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Enviar 1 imagem/i })).toBeInTheDocument();
  });

  it('informa validação de extensão e tamanho antes do upload', async () => {
    render(<ImageGalleryPanel taskId="task-1" cycleVersion={3} initialExpanded={true} />);
    await screen.findByText('Nenhuma imagem anexada.');
    const input = screen.getByLabelText(/Selecionar imagens/i);
    fireEvent.change(input, { target: { files: [new File(['pdf'], 'documento.pdf', { type: 'application/pdf' })] } });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Use somente JPG/i));
    expect(auth.upload).not.toHaveBeenCalled();
  });

  it('cancela a tarefa antiga e descarta um Blob que termina depois da troca', async () => {
    const late = deferred<Blob>();
    const delayedBody = vi.fn(() => late.promise);
    auth.request.mockImplementation(async (path: string) => {
      if (path === '/tasks/task-1/images') return listing(photo('old', 'Autora anterior'));
      if (path === '/images/old/content') return { ok: true, status: 200, blob: delayedBody };
      if (path === '/tasks/task-2/images') return listing(photo('new', 'Autora atual'));
      return { ok: true, status: 200, blob: async () => body() };
    });
    const gallery = render(<ImageGalleryPanel taskId="task-1" cycleVersion={1} initialExpanded />);
    await waitFor(() => expect(delayedBody).toHaveBeenCalled());
    const oldRequest = auth.request.mock.calls.find(([path]) => path === '/images/old/content')?.[1];
    expect(oldRequest?.cache).toBe('no-store');
    gallery.rerender(<ImageGalleryPanel taskId="task-2" cycleVersion={1} initialExpanded />);
    expect(await screen.findByAltText('Imagem enviada por Autora atual')).toBeInTheDocument();
    expect(oldRequest?.signal.aborted).toBe(true);
    await act(async () => late.resolve(body()));
    expect(screen.queryByAltText('Imagem enviada por Autora anterior')).toBeNull();
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    gallery.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
  });

  it('limpa miniatura, ampliação e prévia na troca de sessão, mesmo para o mesmo usuário', async () => {
    const refreshed = deferred<Response>();
    auth.request.mockResolvedValueOnce(listing(photo('old', 'Autora anterior')))
      .mockResolvedValueOnce({ ok: true, blob: async () => body() })
      .mockReturnValueOnce(refreshed.promise);
    const gallery = render(<ImageGalleryPanel taskId="task-1" cycleVersion={1} initialExpanded />);
    fireEvent.change(await screen.findByLabelText(/Selecionar imagens/i), {
      target: { files: [new File(['fixture'], 'preview.png', { type: 'image/png' })] },
    });
    fireEvent.click(await screen.findByRole('button', { name: /Ampliar imagem/i }));
    auth.sessionId = 'second-session';
    gallery.rerender(<ImageGalleryPanel taskId="task-1" cycleVersion={1} initialExpanded />);
    expect(screen.queryByRole('dialog', { name: 'Visualização ampliada' })).toBeNull();
    expect(screen.queryByAltText('Imagem enviada por Autora anterior')).toBeNull();
    expect(screen.queryByAltText('Pré-visualização de preview.png')).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview.png');
    await act(async () => refreshed.resolve(listing()));
    auth.status = 'anonymous';
    gallery.rerender(<ImageGalleryPanel taskId="task-1" cycleVersion={1} initialExpanded />);
    expect(screen.queryByRole('button', { name: /Recolher imagens da tarefa/i })).toBeNull();
  });

  it('não baixa a imagem quando a nova consulta de conteúdo é recusada', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    auth.request.mockResolvedValueOnce(listing(photo('one', 'Autora fictícia')))
      .mockResolvedValueOnce({ ok: true, blob: async () => body() })
      .mockResolvedValueOnce(Response.json({}, { status: 404 }));
    render(<ImageGalleryPanel taskId="task-1" cycleVersion={1} initialExpanded />);
    fireEvent.click(await screen.findByRole('button', { name: /Ampliar imagem/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Baixar imagem ampliada' }));
    expect(await screen.findByText(/não tem mais acesso às imagens/i)).toBeInTheDocument();
    expect(auth.request).toHaveBeenLastCalledWith('/images/one/content', expect.objectContaining({ cache: 'no-store' }));
    expect(click).not.toHaveBeenCalled();
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByAltText('Imagem enviada por Autora fictícia')).toBeNull();
  });

  it('usa os bytes da nova resposta para download e revoga a URL temporária ao desmontar', async () => {
    const fresh = body();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.mocked(URL.createObjectURL).mockReturnValueOnce('blob:thumbnail').mockReturnValueOnce('blob:download');
    auth.request.mockResolvedValueOnce(listing(photo('one', 'Autora fictícia')))
      .mockResolvedValueOnce({ ok: true, blob: async () => body() })
      .mockResolvedValueOnce({ ok: true, blob: async () => fresh });
    const gallery = render(<ImageGalleryPanel taskId="task-1" cycleVersion={1} initialExpanded />);
    fireEvent.click(await screen.findByRole('button', { name: 'Baixar imagem enviada por Autora fictícia' }));
    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    expect(URL.createObjectURL).toHaveBeenLastCalledWith(fresh);
    expect(auth.request.mock.calls.filter(([path]) => path === '/images/one/content')).toHaveLength(2);
    gallery.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:thumbnail');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:download');
  });

  it('mantém o histórico sem imagem até a revalidação e respeita a perda de acesso', async () => {
    const refreshed = deferred<Response>();
    auth.request.mockResolvedValueOnce(listing(photo('one', 'Autora fictícia')))
      .mockResolvedValueOnce({ ok: true, blob: async () => body() })
      .mockReturnValueOnce(refreshed.promise);
    render(<ImageGalleryPanel taskId="task-1" cycleVersion={1} initialExpanded />);
    fireEvent.click(await screen.findByRole('button', { name: /Ampliar imagem/i }));
    pageEvent('pagehide');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByAltText('Imagem enviada por Autora fictícia')).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
    pageEvent('pageshow');
    await waitFor(() => expect(auth.request).toHaveBeenCalledTimes(3));
    expect(auth.request).toHaveBeenLastCalledWith('/tasks/task-1/images', expect.objectContaining({ cache: 'no-store' }));
    expect(screen.queryByAltText('Imagem enviada por Autora fictícia')).toBeNull();
    await act(async () => refreshed.resolve(Response.json({}, { status: 404 })));
    expect(screen.getByText(/não tem mais acesso às imagens/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Baixar imagem/i })).toBeNull();
  });
});
