import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hmlStoragePath } from './hml.js';
import { validateProductionConfig } from './production-policy.js';
import { storageDriver } from '../infrastructure/database/attachment-binary.js';

dotenv.config({ path: new URL('../../../.env', import.meta.url), quiet: true });

const hml = process.env.FLUXO_ENV === 'HML';

const parsePort = (value) => {
  const port = Number(value ?? 3001);

  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('PORT deve ser um número inteiro entre 1 e 65535.');
  }

  return port;
};

const parseOrigins = (value) =>
  (value ?? 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

const parsePositiveInteger = (name, value, fallback) => {
  const parsed = Number(value ?? fallback);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} deve ser um número inteiro positivo.`);
  }

  return parsed;
};

const required = (name) => {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} deve ser definida no ambiente.`);
  }

  return value;
};

const parseTrustProxy = (value) => {
  if (value === undefined || value === '' || value === '0' || value === 'false') return false;
  if (value === '1' || value === 'true') return 1;
  if (/^\d+$/.test(value)) return Number(value);
  return value;
};

const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url));
const resolveRepositoryPath = (value) => path.resolve(repositoryRoot, value);

export const env = Object.freeze({
  hml,
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parsePort(process.env.PORT),
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  corsOrigins: parseOrigins(process.env.CORS_ORIGINS),
  jwtAccessSecret: required('JWT_ACCESS_SECRET'),
  authDataEncryptionKey: process.env.AUTH_DATA_ENCRYPTION_KEY ?? '',
  accessTokenTtlSeconds: parsePositiveInteger(
    'ACCESS_TOKEN_TTL_SECONDS',
    process.env.ACCESS_TOKEN_TTL_SECONDS,
    900,
  ),
  sessionAbsoluteSeconds: parsePositiveInteger('SESSION_ABSOLUTE_SECONDS', process.env.SESSION_ABSOLUTE_SECONDS, 28_800),
  sessionPrivilegedIdleSeconds: parsePositiveInteger('SESSION_PRIVILEGED_IDLE_SECONDS', process.env.SESSION_PRIVILEGED_IDLE_SECONDS, 900),
  sessionIdleSeconds: parsePositiveInteger('SESSION_IDLE_SECONDS', process.env.SESSION_IDLE_SECONDS, 1800),
  sessionActivityIntervalSeconds: parsePositiveInteger('SESSION_ACTIVITY_INTERVAL_SECONDS', process.env.SESSION_ACTIVITY_INTERVAL_SECONDS, 15),
  sessionWarningSeconds: parsePositiveInteger('SESSION_WARNING_SECONDS', process.env.SESSION_WARNING_SECONDS, 120),
  passwordResetTtlMinutes: parsePositiveInteger(
    'PASSWORD_RESET_TTL_MINUTES',
    process.env.PASSWORD_RESET_TTL_MINUTES,
    30,
  ),
  loginWindowMinutes: parsePositiveInteger(
    'LOGIN_RATE_WINDOW_MINUTES',
    process.env.LOGIN_RATE_WINDOW_MINUTES,
    15,
  ),
  loginMaxAttempts: parsePositiveInteger(
    'LOGIN_RATE_MAX_ATTEMPTS',
    process.env.LOGIN_RATE_MAX_ATTEMPTS,
    10,
  ),
  cookieSecure: process.env.COOKIE_SECURE === '1',
  hmlTaskOperatorId: process.env.HML_TASK_OPERATOR_ID?.trim(),
  adminTaskCreationEnabled: process.env.ADMIN_TASK_CREATION_ENABLED === '1',
  imageStoragePath:
    (hml ? hmlStoragePath('images') : process.env.IMAGE_STORAGE_PATH) ??
    fileURLToPath(new URL('../../storage/images', import.meta.url)),
  imageStorageDriver: storageDriver(process.env.IMAGE_STORAGE_DRIVER, 'IMAGE_STORAGE_DRIVER'),
  attachmentStoragePath: (hml ? hmlStoragePath('attachments') : process.env.ATTACHMENT_STORAGE_PATH) ?? fileURLToPath(new URL('../../storage/attachments', import.meta.url)),
  attachmentStorageDriver: storageDriver(process.env.ATTACHMENT_STORAGE_DRIVER, 'ATTACHMENT_STORAGE_DRIVER'),
  attachmentUploadTimeoutMs: parsePositiveInteger('TASK_FILE_RECEIVE_TIMEOUT_MS', process.env.TASK_FILE_RECEIVE_TIMEOUT_MS, 120000),
  attachmentTechnicalMaxBytes: parsePositiveInteger('TASK_FILE_ATTACHMENT_MAX_BYTES', process.env.TASK_FILE_ATTACHMENT_MAX_BYTES, 20 * 1024 * 1024),
  attachmentUserQuotaBytes: parsePositiveInteger('ATTACHMENT_USER_QUOTA_BYTES', process.env.ATTACHMENT_USER_QUOTA_BYTES, 100 * 1024 * 1024),
  attachmentScannerEnabled: process.env.ATTACHMENT_SCANNER_ENABLED === '1',
  attachmentStagingTtlMinutes: parsePositiveInteger('TASK_FILE_STAGING_TTL_MINUTES', process.env.TASK_FILE_STAGING_TTL_MINUTES, 60),
  uploadRateWindowMinutes: parsePositiveInteger('UPLOAD_RATE_WINDOW_MINUTES', process.env.UPLOAD_RATE_WINDOW_MINUTES, 15),
  uploadRateMaxAttempts: parsePositiveInteger('UPLOAD_RATE_MAX_ATTEMPTS', process.env.UPLOAD_RATE_MAX_ATTEMPTS, 60),
  taskFileImageMaxBytes: parsePositiveInteger('TASK_FILE_IMAGE_MAX_BYTES', process.env.TASK_FILE_IMAGE_MAX_BYTES, 10 * 1024 * 1024),
  taskFileScanTimeoutMs: parsePositiveInteger('TASK_FILE_SCAN_TIMEOUT_MS', process.env.TASK_FILE_SCAN_TIMEOUT_MS, 30000),
  taskFileUserReceivers: parsePositiveInteger('TASK_FILE_USER_RECEIVERS', process.env.TASK_FILE_USER_RECEIVERS, 2),
  taskFileInstanceReceivers: parsePositiveInteger('TASK_FILE_INSTANCE_RECEIVERS', process.env.TASK_FILE_INSTANCE_RECEIVERS, 4),
  taskFileScanners: parsePositiveInteger('TASK_FILE_SCANNERS', process.env.TASK_FILE_SCANNERS, 2),
  taskFileGlobalStagingBytes: parsePositiveInteger('TASK_FILE_GLOBAL_STAGING_BYTES', process.env.TASK_FILE_GLOBAL_STAGING_BYTES, 512 * 1024 * 1024),
  taskFileUserStagingBytes: parsePositiveInteger('TASK_FILE_USER_STAGING_BYTES', process.env.TASK_FILE_USER_STAGING_BYTES, 100 * 1024 * 1024),
  taskFileUserStagingCount: parsePositiveInteger('TASK_FILE_USER_STAGING_COUNT', process.env.TASK_FILE_USER_STAGING_COUNT, 10),
  taskFileTaskBytes: parsePositiveInteger('TASK_FILE_TASK_BYTES', process.env.TASK_FILE_TASK_BYTES, 200 * 1024 * 1024),
  taskFileTaskCount: parsePositiveInteger('TASK_FILE_TASK_COUNT', process.env.TASK_FILE_TASK_COUNT, 20),
  taskFileUserBytes: parsePositiveInteger('TASK_FILE_USER_BYTES', process.env.TASK_FILE_USER_BYTES, 1024 * 1024 * 1024),
  taskFilePhysicalBytes: process.env.TASK_FILE_PHYSICAL_BYTES,
  taskFilePhysicalMarginBytes: process.env.TASK_FILE_PHYSICAL_MARGIN_BYTES,
  taskFileLegacyBytes: process.env.TASK_FILE_LEGACY_BYTES,
  taskFileVolumeId: process.env.TASK_FILE_VOLUME_ID,
  // Fase 5.1.1: contrato de storage privado do Chat. O recurso HTTP permanece desabilitado.
  chatAttachmentStorageEnabled: process.env.CHAT_ATTACHMENT_STORAGE_ENABLED === '1',
  chatAttachmentStorageDriver: storageDriver(process.env.CHAT_ATTACHMENT_STORAGE_DRIVER, 'CHAT_ATTACHMENT_STORAGE_DRIVER'),
  chatAttachmentStoragePath:
    (hml ? hmlStoragePath('chat-attachments') : process.env.CHAT_ATTACHMENT_STORAGE_PATH
      ? resolveRepositoryPath(process.env.CHAT_ATTACHMENT_STORAGE_PATH)
      : fileURLToPath(new URL('../../storage/chat-attachments', import.meta.url))),
  chatAttachmentStorageMaxBytes: parsePositiveInteger(
    'CHAT_ATTACHMENT_STORAGE_MAX_BYTES',
    process.env.CHAT_ATTACHMENT_STORAGE_MAX_BYTES,
    20 * 1024 * 1024,
  ),
  chatAttachmentStorageTimeoutMs: parsePositiveInteger(
    'CHAT_ATTACHMENT_STORAGE_TIMEOUT_MS',
    process.env.CHAT_ATTACHMENT_STORAGE_TIMEOUT_MS,
    300000,
  ),
  chatAttachmentStorageMaxConcurrentWrites: parsePositiveInteger(
    'CHAT_ATTACHMENT_STORAGE_MAX_CONCURRENT_WRITES',
    process.env.CHAT_ATTACHMENT_STORAGE_MAX_CONCURRENT_WRITES,
    4,
  ),
  chatAttachmentStagingTtlMinutes: parsePositiveInteger(
    'CHAT_ATTACHMENT_STAGING_TTL_MINUTES',
    process.env.CHAT_ATTACHMENT_STAGING_TTL_MINUTES,
    1440,
  ),
  chatAttachmentQuarantineDays: parsePositiveInteger(
    'CHAT_ATTACHMENT_QUARANTINE_DAYS',
    process.env.CHAT_ATTACHMENT_QUARANTINE_DAYS,
    30,
  ),
  // Reservadas: não ativam scanner ou quotas nesta subfase.
  chatAttachmentScannerEnabled: process.env.CHAT_ATTACHMENT_SCANNER_ENABLED === '1',
  chatAttachmentUserQuotaBytes: process.env.CHAT_ATTACHMENT_USER_QUOTA_BYTES ?? '',
  chatAttachmentConversationQuotaBytes: process.env.CHAT_ATTACHMENT_CONVERSATION_QUOTA_BYTES ?? '',
  mailEnabled: process.env.MAIL_ENABLED === '1',
  mailHost: process.env.MAIL_HOST ?? 'localhost',
  mailPort: parsePositiveInteger('MAIL_PORT', process.env.MAIL_PORT, 25),
  mailConnectionTimeout: parsePositiveInteger('MAIL_CONNECTION_TIMEOUT_MS', process.env.MAIL_CONNECTION_TIMEOUT_MS, 10000),
  mailGreetingTimeout: parsePositiveInteger('MAIL_GREETING_TIMEOUT_MS', process.env.MAIL_GREETING_TIMEOUT_MS, 10000),
  mailSocketTimeout: parsePositiveInteger('MAIL_SOCKET_TIMEOUT_MS', process.env.MAIL_SOCKET_TIMEOUT_MS, 30000),
  mailUser: process.env.MAIL_USER ?? '',
  mailPass: process.env.MAIL_PASS ?? '',
  mailFrom: process.env.MAIL_FROM ?? 'seaf@instituto.local',
  mailFromName: process.env.MAIL_FROM_NAME ?? 'SEAF Gestão de Tarefas',
  appBaseUrl: process.env.APP_BASE_URL ?? 'http://localhost:5173',
});

validateProductionConfig(env);
