import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createAttachmentService } from '../../src/modules/attachments/attachment.service.js';

describe('attachment.service', () => {
  it('associa o objeto previamente aprovado ao ciclo inicial, sem mover bytes', async () => {
    const staged = {
      id: 'staged-test', stagingKey: 's04/object-test', originalName: 'benign.png',
      mimeType: 'image/png', sizeBytes: 100n, checksum: 'test',
    };
    const calls = [];
    const tx = {
      stagedUpload: {
        findMany: async ({ where }) => {
          assert.equal(where.uploadedById, 'actor-test');
          assert.equal(where.status, 'STAGED');
          return [staged];
        },
        updateMany: async () => { calls.push('claimed'); return { count: 1 }; },
      },
      taskAttachment: { create: async ({ data }) => { calls.push('inserted'); return data; } },
    };
    const taskFiles = { publish: async (transaction, input) => {
      assert.equal(transaction, tx);
      assert.equal(input.taskId, 'task-test');
      assert.equal(input.files[0].storageKey, staged.stagingKey);
      calls.push('verified');
    } };
    const service = createAttachmentService({ prisma: {}, taskFiles });
    const [result] = await service.claimInitial(tx, 'actor-test', 'cycle-test', [staged.id], 'task-test');
    assert.equal(result.origin, 'INITIAL');
    assert.equal(result.storageKey, staged.stagingKey);
    assert.deepEqual(calls, ['verified', 'claimed', 'inserted']);
  });
});
describe('attachment.validation', () => {
  it('PDF: rejeita cabeçalho inválido', async () => {
    const { inspectAttachment } = await import('../../src/modules/attachments/attachment.validation.js');
    const fs = await import('node:fs/promises');
    const os = await import('node:os');
    const path = await import('node:path');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'seaf-validate-'));
    try {
      const filePath = path.join(dir, 'bad.pdf');
      await fs.writeFile(filePath, 'not a pdf content');
      await assert.rejects(inspectAttachment({ path: filePath, originalname: 'bad.pdf', size: 23 }), (e) => e.code === 'ATTACHMENT_CONTENT_MISMATCH' || e.code === 'ATTACHMENT_PDF_INVALID_HEADER');
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('PDF: rejeita documento sem startxref', async () => {
    const { inspectAttachment } = await import('../../src/modules/attachments/attachment.validation.js');
    const fs = await import('node:fs/promises');
    const os = await import('node:os');
    const path = await import('node:path');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'seaf-validate-'));
    try {
      const filePath = path.join(dir, 'bad2.pdf');
      await fs.writeFile(filePath, '%PDF-1.4\ncontent without xref');
      await assert.rejects(inspectAttachment({ path: filePath, originalname: 'bad2.pdf', size: 45 }), (e) => e.code === 'ATTACHMENT_PDF_MALFORMED');
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
