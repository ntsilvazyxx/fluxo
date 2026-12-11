import cors from 'cors';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';

import { env } from './config/env.js';
import { createPrismaClient } from './infrastructure/database/prisma.js';
import { correlationId } from './middlewares/correlation-id.js';
import { errorHandler } from './middlewares/error-handler.js';
import { notFound } from './middlewares/not-found.js';
import { createApiRouter } from './routes/index.js';
import { createOutboxWorker } from './modules/outbox/outbox.worker.js';
import { createEmailSender } from './modules/outbox/outbox.sender.js';
import { AppError } from './shared/errors/app-error.js';
import { createTaskFileStorage } from './modules/attachments/task-file-storage.js';
import { createTaskFileScanner } from './modules/attachments/task-file-scanner.js';
import { createTaskFileService } from './modules/attachments/task-file.service.js';
import { createTaskFileUpload } from './modules/attachments/task-file-upload.js';
import { createLocalChatAttachmentStorage } from './modules/chat/chat-attachment.local-storage.js';
import { createChatAttachmentDatabaseStorage } from './modules/chat/chat-attachment.database-storage.js';

// Match before CORS, body parsing and the router so denials also carry the policy.
const privateMediaPath = /^\/api\/v1\/(?:images|task-uploads|tasks\/diligences\/inbox|tasks\/[^/]+\/(?:images|chat\/(?:messages|attachments)))(?:\/|$)/i;

export const createApp = ({
  prisma = createPrismaClient(),
  config = env,
  passwordResetNotifier,
  taskFileStorage,
  taskFileScanner,
  databaseReady,
  prepareOutboxWorker = false,
} = {}) => {
  config = { ...env, ...config };
  const app = express();
  const emailSender = createEmailSender({ config });
  const taskFiles = createTaskFileService({
    prisma, config,
    storage: taskFileStorage ?? createTaskFileStorage(config.attachmentStoragePath, config.taskFileVolumeId),
    scanner: taskFileScanner ?? createTaskFileScanner(),
  });
  const receiveTaskFile = createTaskFileUpload({ taskFiles, config });
  app.locals.taskFiles = taskFiles;
  const chatStaging = config.chatAttachmentStorageDriver === 'database'
    ? createLocalChatAttachmentStorage({
      rootPath: config.chatAttachmentStoragePath,
      timeoutMs: config.chatAttachmentStorageTimeoutMs,
      maxConcurrentWrites: config.chatAttachmentStorageMaxConcurrentWrites,
    })
    : undefined;
  const chatBinaryStorage = chatStaging && createChatAttachmentDatabaseStorage(prisma, chatStaging);
  app.locals.reconcileAttachments = async () => {
    await Promise.all([taskFiles.reconcile(), chatBinaryStorage?.cleanup()]);
  };

  app.set('trust proxy', config.trustProxy ?? false);
  app.disable('x-powered-by');
  app.use(correlationId);
  app.use((req, res, next) => {
    if (privateMediaPath.test(req.path)) res.set('Cache-Control', 'private, no-store');
    next();
  });
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (
          !origin ||
          config.corsOrigins.includes(origin) ||
          (config.nodeEnv !== 'production' && /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin))
        ) {
          callback(null, true);
          return;
        }

        callback(new AppError(403, 'ORIGIN_NOT_ALLOWED', 'Origem não permitida pelo CORS.'));
      },
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/v1', createApiRouter({
    prisma, config, passwordResetNotifier, taskFiles, receiveTaskFile, databaseReady, storage: chatStaging,
  }));
  app.use(notFound);
  app.use(errorHandler);

  if (prepareOutboxWorker) {
    app.locals.outboxWorker = createOutboxWorker({ prisma, emailSender, config });
  }

  return app;
};
