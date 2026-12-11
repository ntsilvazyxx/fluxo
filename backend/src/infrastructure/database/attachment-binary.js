import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { AppError } from '../../shared/errors/app-error.js';

export const MAX_DATABASE_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const PACKET_OVERHEAD_BYTES = 4096;
const MAX_ACTIVE_TRANSFERS = 4;
const DOWNLOAD_CHUNK_BYTES = 64 * 1024;
let activeTransfers = 0;

const unavailable = () => new AppError(503, 'ATTACHMENT_BINARY_UNAVAILABLE', 'Conteúdo do anexo indisponível no banco.');

export function storageDriver(value, variable) {
  const driver = value ?? 'local';
  if (driver !== 'local' && driver !== 'database') {
    throw new Error(`${variable} deve ser local ou database.`);
  }
  return driver;
}

function reserveTransfer() {
  if (activeTransfers >= MAX_ACTIVE_TRANSFERS) {
    throw new AppError(429, 'ATTACHMENT_BINARY_BUSY', 'Limite de transferências de anexos atingido.');
  }
  activeTransfers++;
  return () => { activeTransfers--; };
}

function attachmentSize(size) {
  const bytes = Number(size);
  if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > MAX_DATABASE_ATTACHMENT_BYTES) throw unavailable();
  return bytes;
}

function verify(content, size, sha256) {
  if (!content || content.byteLength !== attachmentSize(size) ||
      createHash('sha256').update(content).digest('hex') !== sha256) throw unavailable();
}

async function assertAttachmentPacket(client, size) {
  const [{ bytes } = {}] = await client.$queryRaw`SELECT @@SESSION.max_allowed_packet AS bytes`;
  if (!(Number(bytes) >= attachmentSize(size) + PACKET_OVERHEAD_BYTES)) {
    throw new AppError(503, 'ATTACHMENT_DATABASE_PACKET_LIMIT', 'max_allowed_packet é insuficiente para o tamanho do anexo.');
  }
}

export async function storeAttachmentBinary(client, model, key, { size, sha256, open, stagingPending = false }) {
  const length = attachmentSize(size);
  const release = reserveTransfer();
  try {
    await assertAttachmentPacket(client, length);
    const content = Buffer.allocUnsafe(length);
    let offset = 0;
    for await (const chunk of await open()) {
      if (offset + chunk.byteLength > length) throw unavailable();
      content.set(chunk, offset);
      offset += chunk.byteLength;
    }
    if (offset !== length) throw unavailable();
    verify(content, length, sha256);
    const [id] = Object.keys(key);
    await client[model].create({
      data: { ...key, content, stagingPending },
      select: { [id]: true },
    });
  } finally {
    release();
  }
}

function* downloadChunks(content) {
  for (let offset = 0; offset < content.byteLength; offset += DOWNLOAD_CHUNK_BYTES) {
    yield Buffer.from(content.subarray(offset, offset + DOWNLOAD_CHUNK_BYTES));
  }
}

export async function openAttachmentBinary(model, key, size, sha256) {
  attachmentSize(size);
  const release = reserveTransfer();
  try {
    const row = await model.findUnique({ where: key, select: { content: true } });
    verify(row?.content, size, sha256);
    const stream = Readable.from(downloadChunks(row.content), { objectMode: false });
    const timer = setTimeout(() => stream.destroy(), 120_000);
    timer.unref();
    const closed = new Promise((resolve) => {
      stream.once('close', () => {
        clearTimeout(timer);
        release();
        resolve();
      });
    });
    return {
      createReadStream: () => stream,
      close() {
        stream.destroy();
        return closed;
      },
    };
  } catch (error) {
    release();
    throw error;
  }
}
