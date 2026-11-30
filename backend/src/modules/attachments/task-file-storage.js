import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readFile, realpath, rm, statfs } from 'node:fs/promises';
import path from 'node:path';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { AppError } from '../../shared/errors/app-error.js';

const unavailable = () => new AppError(503, 'TASK_FILE_STORAGE_UNAVAILABLE', 'Armazenamento de anexos indisponível.');
const keyPattern = /^s04\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function createTaskFileStorage(rootPath, volumeId) {
  const root = path.resolve(rootPath ?? 'storage/attachments');
  const directory = path.join(root, 's04');
  const marker = path.join(root, '.seaf-task-files-volume');
  const checkedDirectory = async () => {
    try {
      if (!volumeId || await realpath(root) !== root || await realpath(directory) !== directory) throw unavailable();
      const info = await lstat(marker);
      if (!info.isFile() || info.size > 256 || (await readFile(marker, 'utf8')).trim() !== volumeId) throw unavailable();
    } catch {
      throw unavailable();
    }
  };
  const resolve = (key) => {
    if (!keyPattern.test(key)) throw unavailable();
    return path.join(directory, key.slice(4));
  };
  return {
    key: (id) => `s04/${id}`,
    resolve,
    async capacity() {
      await checkedDirectory();
      const stats = await statfs(directory, { bigint: true });
      return { total: stats.blocks * stats.bsize, free: stats.bavail * stats.bsize };
    },
    async openWrite(key) {
      await checkedDirectory();
      return open(resolve(key), 'wx', 0o600);
    },
    async receive(handle, input, signal, maximumBytes) {
      let size = 0;
      const writeAll = async (chunk) => {
        for (let offset = 0; offset < chunk.length;) {
          signal.throwIfAborted();
          const { bytesWritten } = await handle.write(chunk, offset, chunk.length - offset);
          if (!bytesWritten) throw unavailable();
          offset += bytesWritten;
        }
      };
      const output = new Writable({
        write(chunk, _encoding, done) {
          if (size + chunk.length > maximumBytes) return done(new AppError(413, 'TASK_FILE_TOO_LARGE', 'O arquivo excede o limite permitido.'));
          size += chunk.length;
          writeAll(chunk).then(() => done(), done);
        },
      });
      await pipeline(input, output, { signal });
      await handle.sync();
      return size;
    },
    async remove(key) {
      await checkedDirectory();
      await rm(resolve(key), { force: true });
    },
    async exists(key) {
      await checkedDirectory();
      try {
        const entry = await lstat(resolve(key));
        return entry.isFile();
      } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
      }
    },
    async openVerified(key, size, expectedChecksum) {
      await checkedDirectory();
      const filePath = resolve(key);
      const entry = await lstat(filePath);
      if (!entry.isFile()) throw unavailable();
      const handle = await open(filePath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const before = await handle.stat({ bigint: true });
        if (!before.isFile() || before.size !== BigInt(size)) throw unavailable();
        const hash = createHash('sha256');
        const chunk = Buffer.alloc(64 * 1024);
        for (let position = 0; position < Number(before.size);) {
          const { bytesRead } = await handle.read(chunk, 0, chunk.length, position);
          if (!bytesRead) throw unavailable();
          hash.update(chunk.subarray(0, bytesRead));
          position += bytesRead;
        }
        const after = await handle.stat({ bigint: true });
        if (hash.digest('hex') !== expectedChecksum || before.mtimeNs !== after.mtimeNs || before.ctimeNs !== after.ctimeNs || before.size !== after.size) {
          throw unavailable();
        }
        return handle;
      } catch (error) {
        await handle.close();
        throw error;
      }
    },
  };
}
