import multer from 'multer';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../shared/errors/app-error.js';
import { asyncHandler } from '../../shared/http/async-handler.js';

const disconnected = () => new AppError(400, 'TASK_FILE_UPLOAD_ABORTED', 'O envio do arquivo foi interrompido.');
const timeout = () => new AppError(408, 'TASK_FILE_UPLOAD_TIMEOUT', 'O tempo para receber o arquivo foi excedido.');

export function createTaskFileUpload({ taskFiles, config }) {
  let receiving = 0;
  return ({ field, maxBytes, fields, inspector, schema, stageAttachment = false }, handler) =>
    asyncHandler(async (req, res) => {
      if (!req.is('multipart/form-data')) throw new AppError(400, 'TASK_FILE_MULTIPART_REQUIRED', 'Selecione um arquivo para enviar.');
      if (receiving >= config.taskFileInstanceReceivers) {
        throw new AppError(429, 'TASK_FILE_RECEIVERS_BUSY', 'Há muitos envios de arquivos simultâneos.');
      }
      receiving += 1;
      const controller = new AbortController();
      const { signal } = controller;
      let reservation;
      let receiveTimer;
      let writing;
      let keepStaged = false;
      let slotHeld = true;
      const abortRequest = () => controller.abort(disconnected());
      const abortResponse = () => { if (!res.writableFinished) abortRequest(); };
      const stopReceiving = (cause) => {
        controller.abort(cause);
        req.unpipe();
        req.pause();
        res.once('finish', () => req.destroy());
      };
      let bodyBytes = 0;
      const countBody = (chunk) => {
        bodyBytes += chunk.length;
        if (bodyBytes > maxBytes + 16_384) {
          stopReceiving(new AppError(413, 'TASK_FILE_TOO_LARGE', 'O corpo do envio excede o limite permitido.'));
        }
      };
      req.once('aborted', abortRequest);
      res.once('close', abortResponse);
      try {
        if (req.aborted || res.destroyed) abortRequest();
        signal.throwIfAborted();
        reservation = await taskFiles.reserve(req.auth.userId, maxBytes);
        signal.throwIfAborted();
        const parser = multer({
          limits: { files: 1, fields, parts: fields + 2, fieldSize: 1024, fieldNameSize: 64, fileSize: maxBytes + 1 },
          storage: {
            _handleFile(_request, file, done) {
              const filePath = taskFiles.storage.resolve(reservation.storageKey);
              try {
                signal.throwIfAborted();
                writing = taskFiles.receive(reservation, file.stream, signal, maxBytes);
                writing.then((size) => done(null, { path: filePath, size }), done);
              } catch (error) {
                done(error);
              }
            },
            _removeFile(_request, _file, done) {
              // Cleanup follows the durable reservation, including partially written files.
              done(null);
            },
          },
        }).single(field);
        await new Promise((resolve, reject) => {
          const aborted = () => reject(signal.reason);
          signal.addEventListener('abort', aborted, { once: true });
          receiveTimer = setTimeout(() => stopReceiving(timeout()), config.attachmentUploadTimeoutMs);
          req.on('data', countBody);
          parser(req, res, (error) => {
            signal.removeEventListener('abort', aborted);
            if (error instanceof AppError) return reject(error);
            if (error?.code === 'LIMIT_FILE_SIZE') return reject(new AppError(413, 'TASK_FILE_TOO_LARGE', 'O arquivo excede o limite permitido.'));
            if (error) return reject(new AppError(400, 'TASK_FILE_INVALID_UPLOAD', 'O envio do arquivo é inválido.'));
            resolve();
          });
        });
        clearTimeout(receiveTimer);
        receiving -= 1;
        slotHeld = false;
        if (schema) await new Promise((resolve, reject) => validate(schema)(req, res, (error) => error ? reject(error) : resolve()));
        const file = await taskFiles.inspect(reservation, req.file, inspector, { signal, stageAttachment });
        signal.throwIfAborted();
        await handler(req, res, file);
        keepStaged = stageAttachment;
      } finally {
        clearTimeout(receiveTimer);
        req.off('aborted', abortRequest);
        req.off('data', countBody);
        res.off('close', abortResponse);
        controller.abort();
        if (writing) await writing.catch(() => {});
        if (slotHeld) receiving -= 1;
        if (reservation && !keepStaged) {
          try {
            await taskFiles.discard(reservation.id);
          } catch {
            console.error(JSON.stringify({ event: 'task_file_cleanup_failed', fileId: reservation.id }));
          }
        }
      }
    });
}
