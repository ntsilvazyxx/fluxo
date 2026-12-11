import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { transferEntry } from '../../scripts/attachment-storage-transfer.js';
import {
  MAX_DATABASE_ATTACHMENT_BYTES, openAttachmentBinary, storageDriver, storeAttachmentBinary,
} from '../../src/infrastructure/database/attachment-binary.js';

const model = 'taskFileBinary';
const hash = (buffer) => createHash('sha256').update(buffer).digest('hex');

function fixture(content = Buffer.from('exemplo de conteúdo binário')) {
  const key = { taskFileId: 'test-id' };
  const entry = {
    approved: true, model, key, size: content.length, sha256: hash(content),
    inspect: async () => 'VERIFIED_SOURCE', open: () => Readable.from([content]),
  };
  const rows = new Map();
  const binary = {
    create: async ({ data, select }) => {
      assert.deepEqual(select, { taskFileId: true });
      assert.ok(!rows.has(data.taskFileId), 'não sobrescreve um binário existente');
      rows.set(data.taskFileId, data);
    },
    findUnique: async ({ where: { taskFileId }, select }) => {
      const row = rows.get(taskFileId);
      return row ? Object.fromEntries(Object.keys(select).map((name) => [name, row[name]])) : null;
    },
  };
  const client = { $queryRaw: async () => [{ bytes: 64 * 1024 * 1024 }], [model]: binary };
  return { entry, key, client, rows, binary };
}

test('driver padrão local e valores inválidos são rejeitados', () => {
  assert.equal(storageDriver(undefined, 'DRIVER'), 'local');
  assert.equal(storageDriver('database', 'DRIVER'), 'database');
  assert.throws(() => storageDriver('desconhecido', 'DRIVER'), /DRIVER/);
});

test('transfere uma vez, verifica bytes na retomada e preserva arquivos sem aprovação ou ausentes', async () => {
  const { client, entry, rows } = fixture();
  assert.equal(await transferEntry(client, { ...entry, approved: false }), 'APPROVAL_PENDING');
  assert.equal(await transferEntry(client, { ...entry, inspect: async () => 'MISSING_SOURCE' }), 'MISSING_SOURCE');
  assert.equal(rows.size, 0);
  assert.equal(await transferEntry(client, entry), 'TRANSFERRED');
  assert.equal(await transferEntry(client, { ...entry, inspect: async () => assert.fail('não relê origem já verificada') }), 'ALREADY_VERIFIED');
  assert.equal(rows.size, 1);
  rows.get(entry.key.taskFileId).content[0] ^= 1;
  await assert.rejects(transferEntry(client, entry), { code: 'ATTACHMENT_BINARY_UNAVAILABLE' });
  assert.equal(rows.size, 1);
});

test('preserva bytes próximos ao limite e limita download simultâneo', async () => {
  const content = Buffer.alloc(MAX_DATABASE_ATTACHMENT_BYTES, 0x81);
  const { client, entry, key, binary } = fixture(content);
  await storeAttachmentBinary(client, model, key, entry);
  const open = () => openAttachmentBinary(binary, key, entry.size, entry.sha256);
  const handles = await Promise.all(Array.from({ length: 4 }, open));
  try {
    await assert.rejects(open, { code: 'ATTACHMENT_BINARY_BUSY' });
    const digest = createHash('sha256');
    for await (const chunk of handles[0].createReadStream()) digest.update(chunk);
    assert.equal(digest.digest('hex'), entry.sha256);
  } finally {
    await Promise.all(handles.map((handle) => handle.close()));
  }
  const after = await open();
  await after.close();
});

test('recusa pacote insuficiente e conteúdo inconsistente antes de persistir', async () => {
  const { client, entry, key, rows } = fixture();
  await assert.rejects(storeAttachmentBinary({ ...client, $queryRaw: async () => [{ bytes: 1024 }] }, model, key, entry),
    { code: 'ATTACHMENT_DATABASE_PACKET_LIMIT' });
  await assert.rejects(storeAttachmentBinary(client, model, key, { ...entry, sha256: '0'.repeat(64) }),
    { code: 'ATTACHMENT_BINARY_UNAVAILABLE' });
  await assert.rejects(storeAttachmentBinary(client, model, key, { ...entry, size: MAX_DATABASE_ATTACHMENT_BYTES + 1 }),
    { code: 'ATTACHMENT_BINARY_UNAVAILABLE' });
  assert.equal(rows.size, 0);
});
