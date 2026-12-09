import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { TaskAttachmentsPanel } from './TaskDetailShared.tsx';

it('abre a prévia somente para imagens verificadas e libera a URL ao fechar', async () => {
  const create = vi.fn(() => 'blob:imagem-verificada');
  const revoke = vi.fn();
  const oldCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const oldRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: create });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revoke });
  const request = vi.fn(async (path: string) => {
    if (path.endsWith('/content')) return new Response(new Blob(['imagem'], { type: 'image/png' }));
    if (path.endsWith('/config')) return Response.json({ data: { maxBytes: 20 * 1024 * 1024 } });
    return Response.json({ data: { attachments: [
      { id: 'approved', originalName: 'resultado.png', mimeType: 'image/png', origin: 'INITIAL', verificationStatus: 'VERIFIED' },
      { id: 'pending', originalName: 'pendente.png', mimeType: 'image/png', origin: 'INITIAL', verificationStatus: 'PENDING' },
    ] } });
  });
  const view = render(<TaskAttachmentsPanel taskId="teste" request={request} files={[]} own={false} />);
  try {
    fireEvent.click(await screen.findByRole('button', { name: 'Visualizar resultado.png' }));
    expect(screen.queryByRole('button', { name: 'Visualizar pendente.png' })).not.toBeInTheDocument();
    expect(await screen.findByRole('img', { name: 'resultado.png' })).toHaveAttribute('src', 'blob:imagem-verificada');
    expect(request).toHaveBeenCalledWith('/task-uploads/approved/content');
    fireEvent.click(screen.getByRole('button', { name: 'Fechar visualização' }));
    await waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:imagem-verificada'));
  } finally {
    view.unmount();
    if (oldCreate) Object.defineProperty(URL, 'createObjectURL', oldCreate);
    else Reflect.deleteProperty(URL, 'createObjectURL');
    if (oldRevoke) Object.defineProperty(URL, 'revokeObjectURL', oldRevoke);
    else Reflect.deleteProperty(URL, 'revokeObjectURL');
  }
});
