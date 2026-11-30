import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import express from 'express';
import request from 'supertest';
import { SignJWT } from 'jose';
import { createApp } from '../../src/app.js';
import { correlationId } from '../../src/middlewares/correlation-id.js';
import { errorHandler } from '../../src/middlewares/error-handler.js';
import { createAttachmentRouter } from '../../src/modules/attachments/attachment.routes.js';
import { createAttachmentService } from '../../src/modules/attachments/attachment.service.js';
import { createAttachmentStorage } from '../../src/modules/attachments/attachment.storage.js';
import { createClamAvChatAttachmentScanner } from '../../src/modules/chat/chat-attachment-scanner.js';
import { createTaskChatAttachmentRouter } from '../../src/modules/chat/chat.routes.js';
import { createImageController } from '../../src/modules/images/image.controller.js';
import { createOutboxService } from '../../src/modules/outbox/outbox.service.js';
import { signAccessToken, verifyAccessToken } from '../../src/shared/security/tokens.js';

const TEST_SECRET = '0123456789abcdef0123456789abcdef';
const TEST_CONFIG = {
  nodeEnv: 'test',
  jwtAccessSecret: TEST_SECRET,
  accessTokenTtlSeconds: 900,
  corsOrigins: ['https://seaf.example.gov.br'],
  appBaseUrl: 'https://seaf.example.gov.br',
  cookieSecure: false,
  trustProxy: 1,
  attachmentTechnicalMaxBytes: 1024 * 1024,
  attachmentUserQuotaBytes: 10 * 1024 * 1024,
  attachmentStagingTtlMinutes: 60,
  chatAttachmentStorageEnabled: true,
  chatAttachmentStorageMaxBytes: 1024 * 1024,
};

const listPrefixDirs = (prefix) =>
  readdirSync(tmpdir()).filter((name) => name.startsWith(prefix));

const makeSessionPrisma = (roleCode = 'TECHNICIAN', userId = '00000000-0000-4000-8000-000000000001', extra = {}) => ({
  userSession: {
    findFirst: async () => ({
      id: '00000000-0000-4000-8000-000000000010',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: userId,
        name: 'Teste',
        emailNormalized: 'teste@seaf.gov.br',
        isActive: true,
        deletedAt: null,
        role: { code: roleCode },
      },
    }),
  },
  ...extra,
});

const tempDirs = [];
afterEach(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe('Hardening pré-deploy (Fase 2)', () => {
  it('JWT exige issuer e audience corretos na verificação', async () => {
    const token = await signAccessToken(
      { userId: 'u1', sessionId: 's1', roleCode: 'TECHNICIAN' },
      TEST_CONFIG,
    );
    const payload = await verifyAccessToken(token, TEST_CONFIG);
    assert.equal(payload.iss, 'seaf-api');
    assert.equal(payload.aud, 'seaf-client');

    const forgedWithoutIssAud = await new SignJWT({ sid: 's1', role: 'TECHNICIAN' })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject('u1')
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(new TextEncoder().encode(TEST_SECRET));

    await assert.rejects(() => verifyAccessToken(forgedWithoutIssAud, TEST_CONFIG));
  });

  it('correlationId aplica allowlist estrita e substitui valores inválidos por UUID', async () => {
    const app = express();
    app.use(correlationId);
    app.get('/probe', (req, res) => res.json({ correlationId: req.correlationId }));

    const valid = await request(app).get('/probe').set('x-correlation-id', 'req-123.abc:45_6');
    assert.equal(valid.body.correlationId, 'req-123.abc:45_6');

    const invalid = await request(app).get('/probe').set('x-correlation-id', 'bad value <script>');
    assert.match(invalid.body.correlationId, /^[0-9a-f-]{36}$/i);
  });

  it('app.js configura trust proxy explicitamente conforme config', () => {
    const app = createApp({ prisma: makeSessionPrisma(), config: TEST_CONFIG });
    assert.equal(app.get('trust proxy'), 1);

    const appDefault = createApp({ prisma: makeSessionPrisma(), config: { ...TEST_CONFIG, trustProxy: false } });
    assert.equal(appDefault.get('trust proxy'), false);
  });

  it('image.controller define Cache-Control: private, no-store no download', async () => {
    const app = express();
    const controller = createImageController({
      service: {
        content: async () => ({
          mimeType: 'image/png',
          sizeBytes: 4,
          fileName: 'foto.png',
          body: Buffer.from('1234'),
        }),
      },
    });
    app.get('/img', (req, res, next) => {
      req.auth = { userId: 'u1', roleCode: 'TECHNICIAN' };
      req.validated = { params: { id: '00000000-0000-4000-8000-000000000001' } };
      next();
    }, controller.content);
    const res = await request(app).get('/img');
    assert.equal(res.status, 200);
    assert.equal(res.headers['cache-control'], 'private, no-store');
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
  });

  it('outbox.service usa config.appBaseUrl em vez de fallback localhost', async () => {
    const notifications = [];
    const tx = {
      taskAssignment: { findUnique: async () => ({ userId: 'u1' }) },
      notificationPreference: { findUnique: async () => ({ internalEnabled: true, emailEnabled: false }) },
      notification: { upsert: async ({ create }) => { notifications.push(create); return create; } },
    };
    const outbox = createOutboxService({
      emailSender: { testMode: true },
      config: { appBaseUrl: 'https://seaf.example.gov.br' },
    });
    await outbox.processEvent(tx, {
      id: 'evt-1',
      eventType: 'TASK_ASSIGNED',
      payloadJson: { taskId: 'task-1', assignmentId: 'asg-1', taskTitle: 'Teste' },
    });
    assert.equal(notifications.length, 1);
    assert.ok(notifications[0].body.includes('https://seaf.example.gov.br/'));
    assert.ok(!notifications[0].body.includes('localhost'));
  });

  it('anexos legados: upload sem autorização (ADMIN_MASTER) retorna 403 e não grava em tmpdir nem storage', async () => {
    const storageDir = mkdtempSync(path.join(tmpdir(), 'seaf-test-att-storage-'));
    tempDirs.push(storageDir);
    const prisma = makeSessionPrisma('ADMIN_MASTER');
    const token = await signAccessToken(
      { userId: '00000000-0000-4000-8000-000000000001', sessionId: '00000000-0000-4000-8000-000000000010', roleCode: 'ADMIN_MASTER' },
      TEST_CONFIG,
    );
    const app = express();
    app.use('/api/v1/task-uploads', createAttachmentRouter({
      prisma,
      config: { ...TEST_CONFIG, nodeEnv: 'production', adminTaskCreationEnabled: false, attachmentStoragePath: storageDir },
    }));
    app.use(errorHandler);

    const beforeTmp = new Set(listPrefixDirs('seaf-uploads-'));
    const res = await request(app)
      .post('/api/v1/task-uploads/staged')
      .set('Authorization', `Bearer ${token}`)
      .attach('attachment', Buffer.from('%PDF-1.4\ntest'), 'doc.pdf');

    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'ATTACHMENT_UPLOAD_FORBIDDEN');
    const newTmp = listPrefixDirs('seaf-uploads-').filter((d) => !beforeTmp.has(d));
    assert.equal(newTmp.length, 0);
    assert.equal(readdirSync(storageDir).length, 0);
  });

  it('anexos legados: rotas por ID rejeitam parâmetro não-UUID com 400', async () => {
    const storageDir = mkdtempSync(path.join(tmpdir(), 'seaf-test-att-uuid-'));
    tempDirs.push(storageDir);
    const prisma = makeSessionPrisma('TECHNICIAN');
    const token = await signAccessToken(
      { userId: '00000000-0000-4000-8000-000000000001', sessionId: '00000000-0000-4000-8000-000000000010', roleCode: 'TECHNICIAN' },
      TEST_CONFIG,
    );
    const app = express();
    app.use('/api/v1/task-uploads', createAttachmentRouter({
      prisma,
      config: { ...TEST_CONFIG, attachmentStoragePath: storageDir },
    }));
    app.use(errorHandler);

    const res = await request(app)
      .get('/api/v1/task-uploads/nao-e-uuid/content')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(res.status, 400);
  });

  it('anexos legados: scanner habilitado falha fechado quando indisponível (503)', async () => {
    const storageDir = mkdtempSync(path.join(tmpdir(), 'seaf-test-att-scan-'));
    tempDirs.push(storageDir);
    const unavailableScanner = createClamAvChatAttachmentScanner({
      spawnProcess: () => {
        const child = new EventEmitter();
        queueMicrotask(() => child.emit('error', new Error('ENOENT')));
        return child;
      },
    });
    const service = createAttachmentService({
      prisma: makeSessionPrisma('TECHNICIAN'),
      storage: createAttachmentStorage(storageDir),
      ttlMinutes: 60,
      scannerEnabled: true,
      scanner: unavailableScanner,
    });
    const tmpFile = path.join(storageDir, 'sample.png');
    await import('node:fs/promises').then((fs) => fs.writeFile(
      tmpFile,
      Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082', 'hex'),
    ));
    await assert.rejects(
      () => service.stage({ auth: { userId: 'u1', roleCode: 'TECHNICIAN' } }, { path: tmpFile, originalname: 'a.png', size: 67 }),
      (err) => err.status === 503 && err.code === 'ATTACHMENT_SCANNER_UNAVAILABLE',
    );
  });

  it('chat upload: usuário sem participação é bloqueado antes de gravar em disco e sem vazamento em tmpdir', async () => {
    const storageDir = mkdtempSync(path.join(tmpdir(), 'seaf-test-chat-storage-'));
    tempDirs.push(storageDir);
    const taskId = '00000000-0000-4000-8000-000000000099';
    const prisma = makeSessionPrisma('TECHNICIAN', '00000000-0000-4000-8000-000000000001', {
      task: { findUnique: async () => ({ id: taskId, teamId: 't1', team: { managers: [] } }) },
      chatConversation: { findUnique: async () => ({ id: 'conv-1', taskId, lockState: { isLocked: false } }) },
      chatParticipant: { findUnique: async () => null },
    });
    const token = await signAccessToken(
      { userId: '00000000-0000-4000-8000-000000000001', sessionId: '00000000-0000-4000-8000-000000000010', roleCode: 'TECHNICIAN' },
      TEST_CONFIG,
    );
    const app = express();
    const { authenticate } = await import('../../src/middlewares/authenticate.js');
    app.use(
      '/api/v1/tasks/:taskId/chat/attachments',
      authenticate({ prisma, config: TEST_CONFIG }),
      createTaskChatAttachmentRouter({
        prisma,
        config: { ...TEST_CONFIG, chatAttachmentStoragePath: storageDir },
      }),
    );
    app.use(errorHandler);

    const beforeTmp = new Set(listPrefixDirs('seaf-chat-staged-'));
    const res = await request(app)
      .post(`/api/v1/tasks/${taskId}/chat/attachments/staged`)
      .set('Authorization', `Bearer ${token}`)
      .field('clientUploadId', '00000000-0000-4000-8000-000000000123')
      .attach('attachment', Buffer.from('%PDF-1.4\ntest'), 'doc.pdf');

    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'FORBIDDEN');
    const newTmp = listPrefixDirs('seaf-chat-staged-').filter((d) => !beforeTmp.has(d));
    assert.equal(newTmp.length, 0);
  });
});
