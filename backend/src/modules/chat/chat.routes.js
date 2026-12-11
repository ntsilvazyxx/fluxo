import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { authenticate } from '../../middlewares/authenticate.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../shared/http/async-handler.js';
import { AppError } from '../../shared/errors/app-error.js';
import { createChatService } from './chat.service.js';
import { createChatParticipantService } from './chat-participant.service.js';
import { createChatMessageService } from './chat-message.service.js';
import { createChatLockService } from './chat-lock.service.js';
import { createChatController } from './chat.controller.js';
import { createLocalChatAttachmentStorage } from './chat-attachment.local-storage.js';
import { createChatAttachmentDatabaseStorage } from './chat-attachment.database-storage.js';
import { createClamAvChatAttachmentScanner } from './chat-attachment-scanner.js';
import { createChatAttachmentService } from './chat-attachment.service.js';
import {
  taskIdParamSchema,
  uuidSchema,
  getConversationRouteSchema,
  initLegacyChatRouteSchema,
  listParticipantsRouteSchema,
  addParticipantRouteSchema,
  removeParticipantRouteSchema,
  listMessagesRouteSchema,
  sendMessageRouteSchema,
  advanceReadCursorRouteSchema,
  adminLockRouteSchema,
  stageAttachmentRouteSchema,
  getStagedAttachmentRouteSchema,
  cancelStagedAttachmentRouteSchema,
  downloadAttachmentRouteSchema,
} from './chat.schemas.js';

const uploadTmpRoot = path.join(tmpdir(), 'seaf-chat-staged');

const discardChatTempFiles = async (req) => {
  const candidates = [
    req.file,
    ...(req.files?.attachment ?? []),
    ...(req.files?.file ?? []),
  ].filter(Boolean);
  for (const file of candidates) {
    if (!file?.path) continue;
    try {
      await rm(file.path, { force: true });
      const parent = path.dirname(file.path);
      if (parent && path.basename(parent).startsWith('seaf-chat-staged-')) {
        await rm(parent, { recursive: true, force: true });
      }
    } catch {
      // Melhor esforço na limpeza
    }
  }
};

const receiveChatAttachment = (maxBytes) => {
  const upload = multer({
    storage: multer.diskStorage({
      destination: async (_req, _file, done) => {
        try {
          done(null, await mkdtemp(`${uploadTmpRoot}-`));
        } catch (err) {
          done(err);
        }
      },
      filename: (_req, _file, done) => done(null, randomUUID()),
    }),
    limits: { files: 1, fields: 5, fileSize: maxBytes },
  }).fields([
    { name: 'attachment', maxCount: 1 },
    { name: 'file', maxCount: 1 },
  ]);

  return (req, res, next) => {
    upload(req, res, async (err) => {
      if (err) {
        await discardChatTempFiles(req);
        const isTooLarge = err.code === 'LIMIT_FILE_SIZE';
        return next(new AppError(
          isTooLarge ? 413 : 400,
          isTooLarge ? 'CHAT_ATTACHMENT_TOO_LARGE' : 'INVALID_ATTACHMENT_UPLOAD',
          isTooLarge ? 'O arquivo excede o limite máximo permitido.' : 'Upload de anexo inválido.',
        ));
      }
      next();
    });
  };
};

export const createTaskChatAttachmentRouter = ({
  prisma,
  config,
  storage,
  scanner,
  attachmentService,
}) => {
  const router = Router({ mergeParams: true });

  const defaultStoragePath = config?.chatAttachmentStoragePath
    ?? path.join(tmpdir(), 'seaf-chat-attachments');

  const effectiveStorage = storage ?? createLocalChatAttachmentStorage({
    rootPath: defaultStoragePath,
    timeoutMs: config?.chatAttachmentStorageTimeoutMs,
    maxConcurrentWrites: config?.chatAttachmentStorageMaxConcurrentWrites,
  });

  const effectiveScanner = scanner ?? createClamAvChatAttachmentScanner();

  const userQuotaBytes = Number(config?.chatAttachmentUserQuotaBytes) || 100 * 1024 * 1024;
  const conversationQuotaBytes = Number(config?.chatAttachmentConversationQuotaBytes) || 250 * 1024 * 1024;

  const effectiveAttachmentService = attachmentService ?? createChatAttachmentService({
    prisma,
    storage: effectiveStorage,
    scanner: effectiveScanner,
    enabled: config?.chatAttachmentStorageEnabled ?? false,
    ttlMinutes: config?.chatAttachmentStagingTtlMinutes ?? 1440,
    maxBytes: config?.chatAttachmentStorageMaxBytes ?? 20 * 1024 * 1024,
    userQuotaBytes,
    conversationQuotaBytes,
  });

  const controller = createChatController({
    attachmentService: effectiveAttachmentService,
  });

  const maxBytes = config?.chatAttachmentStorageMaxBytes ?? 20 * 1024 * 1024;
  const uploadLimiter = rateLimit({
    windowMs: (config?.uploadRateWindowMinutes ?? 15) * 60_000,
    limit: config?.uploadRateMaxAttempts ?? 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => (req.auth?.userId ? `usr:${req.auth.userId}` : ipKeyGenerator(req.ip)),
    message: { error: { code: 'TOO_MANY_UPLOADS', message: 'Limite de envios excedido. Aguarde antes de tentar novamente.' } },
  });

  router.post(
    '/staged',
    uploadLimiter,
    asyncHandler(async (req, _res, next) => {
      const parsedTaskId = taskIdParamSchema.safeParse(req.params);
      if (!parsedTaskId.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Parâmetro taskId inválido.');
      }
      const headerClientUploadId = req.headers['x-client-upload-id'] ?? req.headers['idempotency-key'];
      if (headerClientUploadId !== undefined && !uuidSchema.safeParse(headerClientUploadId).success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Identificador clientUploadId inválido.');
      }
      const contentLength = Number(req.headers['content-length'] ?? 0);
      if (Number.isFinite(contentLength) && contentLength > maxBytes + 1024 * 1024) {
        throw new AppError(413, 'CHAT_ATTACHMENT_TOO_LARGE', 'O arquivo excede o limite máximo permitido.');
      }
      if (typeof effectiveAttachmentService.assertCanStage === 'function') {
        await effectiveAttachmentService.assertCanStage(
          req.auth,
          parsedTaskId.data.taskId,
          Number.isFinite(contentLength) ? contentLength : 0,
        );
      }
      next();
    }),
    receiveChatAttachment(maxBytes),
    validate(stageAttachmentRouteSchema),
    asyncHandler(controller.stageAttachment),
    async (err, req, _res, next) => {
      await discardChatTempFiles(req);
      next(err);
    },
  );

  router.get(
    '/staged/:uploadId',
    validate(getStagedAttachmentRouteSchema),
    asyncHandler(controller.getStagedAttachment),
  );

  router.delete(
    '/staged/:uploadId',
    validate(cancelStagedAttachmentRouteSchema),
    asyncHandler(controller.cancelStagedAttachment),
  );

  return router;
};

export const createTaskChatRouter = ({
  prisma,
  config,
  storage,
  scanner,
  attachmentService,
}) => {
  const router = Router();
  const defaultStoragePath = config?.chatAttachmentStoragePath
    ?? path.join(tmpdir(), 'seaf-chat-attachments');

  const effectiveStorage = storage ?? createLocalChatAttachmentStorage({
    rootPath: defaultStoragePath,
    timeoutMs: config?.chatAttachmentStorageTimeoutMs,
    maxConcurrentWrites: config?.chatAttachmentStorageMaxConcurrentWrites,
  });

  const participantService = createChatParticipantService({ prisma });
  const chatService = createChatService({ prisma, participantService });
  const messageService = createChatMessageService({
    prisma,
    storage: effectiveStorage,
    binaryStorage: config?.chatAttachmentStorageDriver === 'database'
      ? createChatAttachmentDatabaseStorage(prisma, effectiveStorage)
      : undefined,
  });
  const lockService = createChatLockService({ prisma });

  const controller = createChatController({
    chatService,
    participantService,
    messageService,
    lockService,
  });

  router.use(authenticate({ prisma, config }));

  router.get(
    '/:taskId/chat',
    validate(getConversationRouteSchema),
    asyncHandler(controller.getConversation),
  );

  router.post(
    '/:taskId/chat/init',
    validate(initLegacyChatRouteSchema),
    asyncHandler(controller.initLegacyChat),
  );

  router.get(
    '/:taskId/chat/participants',
    validate(listParticipantsRouteSchema),
    asyncHandler(controller.listParticipants),
  );

  router.post(
    '/:taskId/chat/participants',
    validate(addParticipantRouteSchema),
    asyncHandler(controller.addParticipant),
  );

  router.delete(
    '/:taskId/chat/participants/:participantId',
    validate(removeParticipantRouteSchema),
    asyncHandler(controller.removeParticipant),
  );

  router.get(
    '/:taskId/chat/messages',
    validate(listMessagesRouteSchema),
    asyncHandler(controller.listMessages),
  );

  router.post(
    '/:taskId/chat/messages',
    validate(sendMessageRouteSchema),
    asyncHandler(controller.sendMessage),
  );

  router.get(
    '/:taskId/chat/messages/:messageId/attachments/:attachmentId/download',
    validate(downloadAttachmentRouteSchema),
    asyncHandler(controller.downloadAttachment),
  );

  router.post(
    '/:taskId/chat/read',
    validate(advanceReadCursorRouteSchema),
    asyncHandler(controller.advanceReadCursor),
  );

  router.post(
    '/:taskId/chat/lock',
    validate(adminLockRouteSchema),
    asyncHandler(controller.adminLock),
  );

  router.use(
    '/:taskId/chat/attachments',
    createTaskChatAttachmentRouter({
      prisma,
      config,
      storage,
      scanner,
      attachmentService,
    }),
  );

  return router;
};
