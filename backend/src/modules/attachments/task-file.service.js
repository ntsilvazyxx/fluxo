import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { runCriticalTransaction } from '../../infrastructure/database/transaction.js';
import { openAttachmentBinary, storeAttachmentBinary } from '../../infrastructure/database/attachment-binary.js';
import { AppError } from '../../shared/errors/app-error.js';

const temporary = ['RECEIVING', 'SCANNING', 'STAGED', 'CLEANUP'];
const sizeOf = (usage) => usage._sum.sizeBytes ?? 0n;
const quota = (code = 'TASK_FILE_QUOTA_EXCEEDED') =>
  new AppError(429, code, 'Limite de armazenamento ou de envios simultâneos atingido.');
const unavailable = () => new AppError(503, 'TASK_FILE_STORAGE_UNAVAILABLE', 'Armazenamento de anexos indisponível.');
const pending = () => new AppError(409, 'TASK_FILE_VERIFICATION_PENDING', 'Arquivo indisponível até a verificação de segurança.');

async function lockQuota(tx) {
  const rows = await tx.$queryRaw(Prisma.sql`SELECT id FROM task_file_gate WHERE id = 1 FOR UPDATE`);
  if (!rows.length) throw unavailable();
}

function physicalPolicy(config) {
  const values = [config.taskFilePhysicalBytes, config.taskFilePhysicalMarginBytes, config.taskFileLegacyBytes];
  if (!values.every((value) => /^\d+$/.test(value ?? ''))) throw unavailable();
  const [ceiling, margin, legacy] = values.map(BigInt);
  if (margin <= 0n || legacy + margin >= ceiling) throw unavailable();
  return { ceiling, margin, legacy };
}

export function createTaskFileService({ prisma, config, storage, scanner, now = () => new Date() }) {
  const database = (kind) => (kind === 'image' ? config.imageStorageDriver : config.attachmentStorageDriver) === 'database';
  const critical = (operation) => runCriticalTransaction(prisma, operation);
  const fromNow = (milliseconds) => new Date(now().getTime() + milliseconds);
  const graceMs = 60_000;
  let publishedCursor;
  const aggregate = (tx, where) => tx.taskFile.aggregate({ where, _sum: { sizeBytes: true }, _count: { _all: true } });
  const activeMetadata = async (tx, where) => {
    const result = await Promise.all([tx.taskAttachment, tx.taskImage].map((model) =>
      model.aggregate({ where: { deletedAt: null, ...where }, _sum: { sizeBytes: true }, _count: { _all: true } }),
    ));
    return {
      count: result.reduce((count, row) => count + row._count._all, 0),
      bytes: result.reduce((bytes, row) => bytes + sizeOf(row), 0n),
    };
  };
  const assertCurrent = (row, state) => {
    if (!row || row.state !== state || row.expiresAt <= now()) throw pending();
  };
  const assertObject = async (key, size, checksum) => {
    try {
      const handle = await storage.openVerified(key, size, checksum);
      await handle.close();
    } catch {
      throw unavailable();
    }
  };

  async function discard(id, { expiredOnly = false, owner } = {}) {
    // A committed publication is immutable, including after an ambiguous commit response.
    const row = await critical(async (tx) => {
      await lockQuota(tx);
      const current = await tx.taskFile.findUnique({ where: { id } });
      if (!current || !temporary.includes(current.state)) return null;
      if (owner && (current.uploadedById !== owner || current.state !== 'STAGED' ||
          !await tx.stagedUpload.findFirst({ where: { id, uploadedById: owner, status: 'STAGED' } }))) return null;
      if (expiredOnly && current.state !== 'CLEANUP' && current.expiresAt > now()) return null;
      if (current.state !== 'CLEANUP') {
        await tx.taskFile.update({ where: { id }, data: { state: 'CLEANUP' } });
        await tx.stagedUpload.updateMany({ where: { id, status: 'STAGED' }, data: { status: 'EXPIRED' } });
      }
      return current;
    });
    if (!row) return false;
    await storage.remove(row.storageKey);
    // The reservation remains charged if physical cleanup cannot be confirmed.
    await prisma.taskFile.deleteMany({ where: { id, state: 'CLEANUP' } });
    return true;
  }

  return {
    storage,
    async receive(reservation, input, signal, maximumBytes) {
      let handle;
      try {
        await prisma.$transaction(async (tx) => {
          await lockQuota(tx);
          assertCurrent(await tx.taskFile.findUnique({ where: { id: reservation.id } }), 'RECEIVING');
          signal.throwIfAborted();
          handle = await storage.openWrite(reservation.storageKey);
        }, { isolationLevel: 'ReadCommitted', maxWait: 5000, timeout: 10000 });
        return await storage.receive(handle, input, signal, maximumBytes);
      } finally {
        await handle?.close();
      }
    },
    async reserve(uploadedById, maximumBytes) {
      const { ceiling, margin, legacy } = physicalPolicy(config);
      const sizeBytes = BigInt(maximumBytes);
      return critical(async (tx) => {
        await lockQuota(tx);
        let volume;
        try {
          volume = await storage.capacity();
        } catch {
          throw unavailable();
        }
        if (ceiling > volume.total) throw unavailable();
        const userTemporary = await aggregate(tx, { uploadedById, state: { in: temporary } });
        const globalTemporary = await aggregate(tx, { state: { in: temporary } });
        const physical = await aggregate(tx, {});
        const userReceivers = await tx.taskFile.count({ where: { uploadedById, state: 'RECEIVING' } });
        if (userReceivers >= config.taskFileUserReceivers ||
            userTemporary._count._all >= config.taskFileUserStagingCount ||
            sizeOf(userTemporary) + sizeBytes > BigInt(config.taskFileUserStagingBytes) ||
            sizeOf(globalTemporary) + sizeBytes > BigInt(config.taskFileGlobalStagingBytes) ||
            sizeOf(physical) + sizeBytes + legacy + margin > ceiling ||
            sizeOf(globalTemporary) + sizeBytes + margin > volume.free) {
          throw quota();
        }
        const id = randomUUID();
        return tx.taskFile.create({ data: {
          id, storageKey: storage.key(id), uploadedById, sizeBytes, state: 'RECEIVING',
          expiresAt: fromNow(config.attachmentUploadTimeoutMs + graceMs),
        } });
      });
    },
    async inspect(reservation, file, inspector, { signal, stageAttachment }) {
      const id = reservation.id;
      if (!file || file.size <= 0) throw new AppError(400, 'TASK_FILE_REQUIRED', 'Selecione um arquivo.');
      if (BigInt(file.size) > reservation.sizeBytes) throw new AppError(413, 'TASK_FILE_TOO_LARGE', 'O arquivo excede o limite permitido.');
      await critical(async (tx) => {
        await lockQuota(tx);
        assertCurrent(await tx.taskFile.findUnique({ where: { id } }), 'RECEIVING');
        if (await tx.taskFile.count({ where: { state: 'SCANNING', expiresAt: { gt: now() } } }) >= config.taskFileScanners) {
          throw quota('TASK_FILE_SCANNER_BUSY');
        }
        await tx.taskFile.update({ where: { id }, data: {
          state: 'SCANNING', expiresAt: fromNow(config.taskFileScanTimeoutMs + graceMs),
        } });
      });
      const metadata = await inspector(file);
      signal.throwIfAborted();
      try {
        const scan = await scanner.scan(file.path, {
          signal, timeoutMs: config.taskFileScanTimeoutMs, maxBytes: Number(reservation.sizeBytes),
        });
        if (scan?.result !== 'CLEAN') throw new AppError(422, 'TASK_FILE_SCAN_BLOCKED', 'Arquivo reprovado na verificação de segurança.');
        signal.throwIfAborted();
        if (metadata.sizeBytes !== file.size) throw unavailable();
        await assertObject(reservation.storageKey, metadata.sizeBytes, metadata.checksum);
      } catch (error) {
        const outcome = error instanceof AppError && error.code === 'TASK_FILE_SCAN_BLOCKED' ? 'BLOCKED' : 'INCONCLUSIVE';
        console.info(JSON.stringify({ event: 'task_file_inspection', fileId: id, outcome }));
        throw error;
      }
      return critical(async (tx) => {
        await lockQuota(tx);
        signal.throwIfAborted();
        assertCurrent(await tx.taskFile.findUnique({ where: { id } }), 'SCANNING');
        const expiresAt = fromNow(config.attachmentStagingTtlMinutes * 60_000);
        const row = await tx.taskFile.update({ where: { id }, data: {
          state: 'STAGED', expiresAt, sizeBytes: BigInt(metadata.sizeBytes), checksum: metadata.checksum,
        } });
        if (stageAttachment) {
          return tx.stagedUpload.create({ data: {
            id, uploadedById: row.uploadedById, stagingKey: row.storageKey,
            originalName: metadata.originalName, mimeType: metadata.mimeType,
            sizeBytes: row.sizeBytes, checksum: row.checksum, status: 'STAGED', expiresAt,
          } });
        }
        return { ...row, ...metadata };
      });
    },
    async publish(tx, { taskId, uploadedById, files, kind }) {
      if (!files.length) return;
      await lockQuota(tx);
      const records = await tx.taskFile.findMany({ where: { id: { in: files.map(({ id }) => id) } } });
      if (records.length !== files.length) throw pending();
      let bytes = 0n;
      for (const file of files) {
        const row = records.find(({ id }) => id === file.id);
        assertCurrent(row, 'STAGED');
        if (row.uploadedById !== uploadedById || row.storageKey !== file.storageKey ||
            row.sizeBytes !== BigInt(file.sizeBytes) || row.checksum !== file.checksum) throw pending();
        if (!database(kind)) await assertObject(row.storageKey, row.sizeBytes, row.checksum);
        bytes += row.sizeBytes;
      }
      const task = await activeMetadata(tx, { cycle: { taskId } });
      const user = await activeMetadata(tx, { uploadedById });
      if (task.count + files.length > config.taskFileTaskCount ||
          task.bytes + bytes > BigInt(config.taskFileTaskBytes) ||
          user.bytes + bytes > BigInt(config.taskFileUserBytes)) throw quota();
      if (database(kind)) {
        for (const row of records) {
          await storeAttachmentBinary(tx, 'taskFileBinary', { taskFileId: row.id }, {
            size: row.sizeBytes, sha256: row.checksum, stagingPending: true,
            open: async () => (await storage.openVerified(row.storageKey, row.sizeBytes, row.checksum)).createReadStream({ start: 0 }),
          });
        }
      }
      await tx.taskFile.updateMany({
        where: { id: { in: files.map(({ id }) => id) } }, data: { state: 'PUBLISHED', expiresAt: null },
      });
    },
    async openPublished(file, kind) {
      const row = await prisma.taskFile.findUnique({ where: { storageKey: file.storageKey } });
      if (row?.state !== 'PUBLISHED' || row.sizeBytes !== file.sizeBytes || row.checksum !== file.checksum ||
          row.uploadedById !== file.uploadedById) throw pending();
      try {
        if (database(kind)) {
          return await openAttachmentBinary(prisma.taskFileBinary, { taskFileId: row.id }, row.sizeBytes, row.checksum);
        }
        return await storage.openVerified(row.storageKey, row.sizeBytes, row.checksum);
      } catch {
        throw unavailable();
      }
    },
    async approvedKeys(files, kind) {
      if (!files.length) return new Set();
      const rows = await prisma.taskFile.findMany({
        where: { storageKey: { in: files.map(({ storageKey }) => storageKey) }, state: 'PUBLISHED' },
        select: { storageKey: true, sizeBytes: true, checksum: true, ...(database(kind) && {
          binary: { select: { taskFileId: true } },
        }) },
      });
      const filesByKey = new Map(files.map((file) => [file.storageKey, file]));
      return new Set(rows.filter((row) => {
        const file = filesByKey.get(row.storageKey);
        return row.sizeBytes === file.sizeBytes && row.checksum === file.checksum && (!database(kind) || row.binary);
      }).map(({ storageKey }) => storageKey));
    },
    discard,
    async reconcile() {
      const expired = await prisma.taskFile.findMany({
        where: { OR: [
          { state: 'CLEANUP' }, { state: { in: temporary }, expiresAt: { lte: now() } },
        ] },
        orderBy: { expiresAt: 'asc' }, take: 100, select: { id: true },
      });
      for (const { id } of expired) {
        try {
          await discard(id, { expiredOnly: true });
        } catch {
          console.error(JSON.stringify({ event: 'task_file_cleanup_failed', fileId: id }));
        }
      }
      const databaseEnabled = database() || database('image');
      const published = await prisma.taskFile.findMany({
        where: { state: 'PUBLISHED', ...(publishedCursor && { id: { gt: publishedCursor } }) },
        orderBy: { id: 'asc' }, take: 100, select: {
          id: true, storageKey: true,
          ...(databaseEnabled && { sizeBytes: true, checksum: true, binary: { select: { stagingPending: true } } }),
        },
      });
      for (const row of published) {
        if (row.binary) {
          if (row.binary.stagingPending) {
            try {
              const verified = await openAttachmentBinary(prisma.taskFileBinary, { taskFileId: row.id }, row.sizeBytes, row.checksum);
              await verified.close();
              await storage.remove(row.storageKey);
              await prisma.taskFileBinary.update({
                where: { taskFileId: row.id }, data: { stagingPending: false }, select: { taskFileId: true },
              });
            } catch {
              console.error(JSON.stringify({ event: 'task_file_cleanup_failed', fileId: row.id }));
            }
          }
          continue;
        }
        if (!await storage.exists(row.storageKey)) {
          console.error(JSON.stringify({ event: 'task_file_published_object_missing', fileId: row.id }));
        }
      }
      publishedCursor = published.length === 100 ? published.at(-1).id : undefined;
    },
  };
}
