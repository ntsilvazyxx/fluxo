import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import { createPrismaClient } from '../src/infrastructure/database/prisma.js';
import { parseDatabaseUrl, runDatabaseCommand } from '../src/infrastructure/database/connection-policy.js';
import { runCriticalTransaction } from '../src/infrastructure/database/transaction.js';
import { openAttachmentBinary, storeAttachmentBinary } from '../src/infrastructure/database/attachment-binary.js';
import { createTaskFileStorage } from '../src/modules/attachments/task-file-storage.js';
import { createLocalChatAttachmentStorage } from '../src/modules/chat/chat-attachment.local-storage.js';
import { CHAT_ATTACHMENT_STORAGE_KINDS, validateStorageKey } from '../src/modules/chat/chat-attachment-storage.contract.js';

const root = path.resolve(import.meta.dirname, '../..');
const taskFields = { id: true, uploadedById: true, storageKey: true, sizeBytes: true, checksum: true, deletedAt: true };
const chatFields = {
  id: true, storagePath: true, sizeBytes: true, sha256: true, uploadedById: true, origin: true,
  sourceUpload: { select: { status: true, uploadedById: true, targetStorageKey: true, sizeBytes: true, sha256: true } },
};

async function* pages(model, where, select) {
  let cursor;
  for (;;) {
    const rows = await model.findMany({
      where: { ...where, ...(cursor && { id: { gt: cursor } }) },
      select, orderBy: { id: 'asc' }, take: 100,
    });
    yield* rows;
    if (rows.length < 100) return;
    cursor = rows.at(-1).id;
  }
}

async function historicalObject(rootPath, key, size, sha256) {
  if (!/^objects\/[0-9a-f]{2}\/[0-9a-f-]{36}\.[a-z0-9]{1,8}$/i.test(key)) return 'UNSUPPORTED_KEY';
  const absolute = path.resolve(rootPath, key);
  try {
    if (!(await lstat(absolute)).isFile() || await realpath(absolute) !== absolute) return 'UNSAFE_SOURCE';
    const handle = await open(absolute, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const before = await handle.stat({ bigint: true });
      if (!before.isFile() || before.size !== size) return 'INTEGRITY_MISMATCH';
      const hash = createHash('sha256');
      for await (const bytes of handle.createReadStream({ autoClose: false })) hash.update(bytes);
      const after = await handle.stat({ bigint: true });
      return after.size === before.size && after.ctimeNs === before.ctimeNs && hash.digest('hex') === sha256
        ? 'VERIFIED_SOURCE' : 'INTEGRITY_MISMATCH';
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (error.code === 'ENOENT') return 'MISSING_SOURCE';
    throw error;
  }
}

async function taskEntry(client, storage, row, legacyRoot) {
  const file = await client.taskFile.findUnique({ where: { storageKey: row.storageKey } });
  const approved = row.storageKey.startsWith('s04/') && file?.state === 'PUBLISHED' && file.uploadedById === row.uploadedById &&
    file.sizeBytes === row.sizeBytes && file.checksum === row.checksum;
  return {
    approved, model: 'taskFileBinary', key: file && { taskFileId: file.id }, size: row.sizeBytes, sha256: row.checksum,
    async inspect() {
      if (!row.storageKey.startsWith('s04/')) return historicalObject(legacyRoot, row.storageKey, row.sizeBytes, row.checksum);
      if (!await storage.exists(row.storageKey)) return 'MISSING_SOURCE';
      try {
        const verified = await storage.openVerified(row.storageKey, row.sizeBytes, row.checksum);
        await verified.close();
        return 'VERIFIED_SOURCE';
      } catch { return 'INTEGRITY_MISMATCH'; }
    },
    open: async () => (await storage.openVerified(row.storageKey, row.sizeBytes, row.checksum)).createReadStream({ start: 0 }),
  };
}

function chatEntry(storage, storageRoot, row) {
  const upload = row.sourceUpload;
  return {
    approved: row.origin === 'UPLOAD' && upload?.status === 'PROMOTED' &&
      upload.uploadedById === row.uploadedById && upload.targetStorageKey === row.storagePath &&
      upload.sizeBytes === row.sizeBytes && upload.sha256 === row.sha256,
    model: 'chatAttachmentBinary', key: { attachmentId: row.id }, size: row.sizeBytes, sha256: row.sha256,
    inspect() {
      validateStorageKey(row.storagePath, CHAT_ATTACHMENT_STORAGE_KINDS.OBJECT);
      return historicalObject(storageRoot, row.storagePath, row.sizeBytes, row.sha256);
    },
    open: () => storage.openReadStream(row.storagePath),
  };
}

async function verifyStored(client, entry) {
  const { model, key, size, sha256 } = entry;
  if (!key) return false;
  const [id] = Object.keys(key);
  if (!await client[model].findUnique({ where: key, select: { [id]: true } })) return false;
  const handle = await openAttachmentBinary(client[model], key, size, sha256);
  await handle.close();
  return true;
}

export async function transferEntry(client, entry) {
  if (!entry.approved) return 'APPROVAL_PENDING';
  if (await verifyStored(client, entry)) return 'ALREADY_VERIFIED';
  const source = await entry.inspect();
  if (source !== 'VERIFIED_SOURCE') return source;
  await storeAttachmentBinary(client, entry.model, entry.key, entry);
  if (!await verifyStored(client, entry)) throw new Error('BINARY_READBACK_MISSING');
  return 'TRANSFERRED';
}

async function main() {
  const [mode, target, ...extra] = process.argv.slice(2);
  if (!['--inventory', '--inventory-functional', '--verify', '--transfer'].includes(mode) || extra.length ||
      (mode === '--transfer' ? !target : target)) {
    console.error('Use --inventory, --inventory-functional, --verify ou --transfer <schema>@<host>:<porta>.');
    process.exitCode = 1;
    return;
  }
  process.chdir(root);
  dotenv.config({ path: path.join(root, '.env'), quiet: true });
  if (mode === '--inventory-functional') {
    const profile = dotenv.config({ path: path.join(root, '.seaf-local.env'), processEnv: {}, quiet: true }).parsed ?? {};
    for (const name of ['DATABASE_URL', 'DB_TRANSPORT', 'DB_TLS_CA_FILE']) {
      if (profile[name] !== undefined) process.env[name] = profile[name];
    }
    process.env.NODE_ENV = 'development';
  }
  const connection = parseDatabaseUrl(process.env.DATABASE_URL);
  const identity = `${connection.database}@${connection.host}:${connection.port}`;
  if (mode === '--inventory-functional' && identity !== 'seaf_gestao_functional@127.0.0.1:3306' ||
      mode === '--transfer' && (target !== identity || (process.env.DB_TRANSPORT ?? 'tls') !== 'tls') ||
      connection.user === 'root') {
    console.error('Destino, transporte ou conta incompatível com o modo solicitado.');
    process.exitCode = 1;
    return;
  }
  const prisma = createPrismaClient();
  try {
    const { env } = await import('../src/config/env.js');
    const taskStorage = createTaskFileStorage(env.attachmentStoragePath, env.taskFileVolumeId);
    const chatStorage = createLocalChatAttachmentStorage({ rootPath: env.chatAttachmentStoragePath });
    const totals = {};
    const digest = createHash('sha256');

    async function processRow(kind, row, loadEntry, lock) {
      let status;
      let source;
      try {
        const entry = await loadEntry(prisma, row);
        if (mode === '--verify') status = await verifyStored(prisma, entry) ? 'VERIFIED_BINARY' : 'MISSING_BINARY';
        else if (mode === '--transfer') {
          status = await runCriticalTransaction(prisma, async (tx) => {
            const fresh = await lock(tx);
            if (!fresh || !entry.approved) return 'APPROVAL_PENDING';
            return transferEntry(tx, await loadEntry(tx, fresh));
          }, { timeout: 30_000 });
        } else {
          source = await entry.inspect();
          status = entry.approved ? source : 'APPROVAL_PENDING';
        }
        if (status === 'VERIFIED_BINARY') digest.update(`${kind}:${row.id}:${entry.size}:${entry.sha256}\n`);
      } catch (error) {
        status = /^[A-Z0-9_]+$/.test(error.code ?? '') ? error.code : 'CHECK_FAILED';
      }
      const category = totals[kind] ??= {};
      category[status] = (category[status] ?? 0) + 1;
      console.info(JSON.stringify({ kind, id: row.id, status, source, removed: row.deletedAt != null }));
    }

    for await (const row of pages(prisma.taskAttachment, {}, {
      ...taskFields, diligenceLink: { select: { attachmentId: true } }, deliberationLink: { select: { attachmentId: true } },
    })) {
      const kind = row.diligenceLink ? 'diligence' : row.deliberationLink ? 'deliberation' : 'task';
      await processRow(kind, row, (tx, item) => taskEntry(tx, taskStorage, item, env.attachmentStoragePath), async (tx) => {
        await tx.$queryRaw`SELECT id FROM task_attachments WHERE id = ${row.id} FOR UPDATE`;
        return tx.taskAttachment.findUnique({ where: { id: row.id }, select: taskFields });
      });
    }
    for await (const row of pages(prisma.taskImage, {}, taskFields)) {
      await processRow('image', row, (tx, item) => taskEntry(tx, taskStorage, item, env.imageStoragePath), async (tx) => {
        await tx.$queryRaw`SELECT id FROM task_images WHERE id = ${row.id} FOR UPDATE`;
        return tx.taskImage.findUnique({ where: { id: row.id }, select: taskFields });
      });
    }
    for await (const row of pages(prisma.chatMessageAttachment, { message: { status: 'PUBLISHED' } }, chatFields)) {
      await processRow('chat', row, (_tx, item) => chatEntry(chatStorage, env.chatAttachmentStoragePath, item), async (tx) => {
        await tx.$queryRaw`SELECT id FROM chat_message_attachments WHERE id = ${row.id} FOR UPDATE`;
        return tx.chatMessageAttachment.findFirst({
          where: { id: row.id, message: { status: 'PUBLISHED' } }, select: chatFields,
        });
      });
    }
    const [{ packet, databaseName, serverId }] = await prisma.$queryRaw`
      SELECT @@SESSION.max_allowed_packet AS packet, DATABASE() AS databaseName, @@server_id AS serverId
    `;
    const [publishedTaskFiles, totalChatAttachments] = await Promise.all([
      prisma.taskFile.count({ where: { state: 'PUBLISHED' } }),
      prisma.chatMessageAttachment.count(),
    ]);
    const binaryCounts = mode === '--verify' ? {
      taskFiles: await prisma.taskFileBinary.count(),
      chat: await prisma.chatAttachmentBinary.count(),
    } : undefined;
    console.info(JSON.stringify({
      databaseName, serverId: Number(serverId), totals, maxAllowedPacket: Number(packet), publishedTaskFiles, totalChatAttachments,
      ...(binaryCounts && { binaryCounts, verifiedDigest: digest.digest('hex') }),
    }));
    if (mode === '--transfer' && Object.values(totals).some((group) =>
      Object.keys(group).some((status) => !['TRANSFERRED', 'ALREADY_VERIFIED'].includes(status)))) process.exitCode = 2;
    if (binaryCounts) {
      const verified = Object.values(totals).reduce((count, group) => count + (group.VERIFIED_BINARY ?? 0), 0);
      if (verified !== binaryCounts.taskFiles + binaryCounts.chat ||
          Object.values(totals).some((group) => Object.keys(group).some((status) => !['VERIFIED_BINARY', 'MISSING_BINARY'].includes(status)))) {
        process.exitCode = 2;
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  await runDatabaseCommand('[Inventário de anexos]', main);
}
