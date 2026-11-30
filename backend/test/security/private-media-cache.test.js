import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { it } from 'node:test';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { signAccessToken } from '../../src/shared/security/tokens.js';

const [userId, sessionId, taskId, imageId, attachmentId] = Array.from({ length: 5 }, () => randomUUID());
const config = {
  jwtAccessSecret: 'synthetic-signing-key-for-private-media-tests',
  corsOrigins: ['https://seaf-fixture.example.test'], mailEnabled: false,
};
const imagePath = `/api/v1/images/${imageId}/content`;
const galleryPath = `/api/v1/tasks/${taskId}/images`;
const attachmentPath = `/api/v1/task-uploads/${attachmentId}/content`;
const bytes = Buffer.from('synthetic bytes, never read from a real volume');
const policy = 'private, no-store';

async function fixture() {
  const state = { visible: true, published: true, storageUp: true, sessionsRead: 0, mediaRead: 0 };
  const task = { id: taskId, currentCycleId: 'synthetic-cycle', teamId: 'synthetic-team', deletedAt: null };
  const cycle = { task, cycleNumber: 1, status: 'IN_PROGRESS', closedAt: null, assignments: [], requests: [] };
  const data = {
    id: imageId, cycleId: task.currentCycleId, cycle, uploadedById: userId,
    uploadedBy: { id: userId, name: 'Fictício' }, deletedAt: null,
    sizeBytes: BigInt(bytes.length), checksum: '0'.repeat(64), storageKey: 'synthetic-key',
    mimeType: 'image/png', originalName: 'synthetic.png',
  };
  const prisma = {
    userSession: { findFirst: async () => {
      state.sessionsRead += 1;
      return {
        expiresAt: new Date(Date.now() + 3600_000), lastActivityAt: new Date(),
        user: { id: userId, role: { code: 'MANAGER' } },
      };
    } },
    task: { findFirst: async () => task },
    taskCycle: { findUnique: async () => cycle },
    teamManager: { findFirst: async () => state.visible ? { id: 'synthetic-manager' } : null },
    taskImage: { findMany: async () => [data], findUnique: async () => data },
    taskAttachment: { findUnique: async () => ({ ...data, id: attachmentId }) },
    taskFile: {
      findMany: async () => [],
      findUnique: async () => state.published ? { ...data, state: 'PUBLISHED' } : null,
    },
  };
  const app = createApp({ prisma, config, taskFileStorage: {
    openVerified: async () => {
      state.mediaRead += 1;
      if (!state.storageUp) throw new Error('synthetic storage failure');
      return { createReadStream: () => Readable.from([bytes]) };
    },
  } });
  const token = await signAccessToken({ userId, sessionId, roleCode: 'MANAGER' }, config);
  return { app, state, authorized: (method, path) => request(app)[method](path).auth(token, { type: 'bearer' }) };
}

it('mantém no-store nas entregas GET e HEAD sem gerar validadores, 304 ou 206 no stream', async () => {
  const { authorized } = await fixture();
  for (const path of [imagePath, attachmentPath]) {
    const get = await authorized('get', path).set('Range', 'bytes=0-3').set('If-None-Match', '"synthetic"');
    assert.equal(get.status, 200, get.text);
    assert.equal(get.headers['cache-control'], policy);
    assert.deepEqual(get.body, bytes);
    for (const name of ['etag', 'last-modified', 'expires', 'content-range', 'accept-ranges', 'location']) {
      assert.equal(get.headers[name], undefined, name);
    }
    const head = await authorized('head', path);
    assert.equal(head.status, 200);
    assert.equal(head.headers['cache-control'], policy);
    assert.equal(head.headers['content-length'], String(bytes.length));
    assert.equal(head.text, undefined);
  }
});

it('preserva o 304 da listagem somente após autorização, com a mesma política de cache', async () => {
  const { app, state, authorized } = await fixture();
  const listed = await authorized('get', galleryPath).set('Origin', config.corsOrigins[0]);
  assert.equal(listed.status, 200);
  assert.equal(listed.headers['cache-control'], policy);
  assert.match(listed.headers.vary, /\bOrigin\b/i);
  assert.match(listed.headers.etag, /^W\//);
  for (const method of ['get', 'head']) {
    const conditional = await authorized(method, galleryPath).set('If-None-Match', listed.headers.etag);
    assert.equal(conditional.status, 304);
    assert.equal(conditional.headers['cache-control'], policy);
  }
  const anonymous = await request(app).get(galleryPath).set('If-None-Match', listed.headers.etag);
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.headers['cache-control'], policy);
  state.visible = false;
  const denied = await authorized('get', galleryPath).set('If-None-Match', listed.headers.etag);
  assert.equal(denied.status, 404);
  assert.equal(denied.headers['cache-control'], policy);
});

it('aplica no-store antes de CORS, autenticação e validação, inclusive em falhas de publicação e storage', async () => {
  const { app, state, authorized } = await fixture();
  const cors = await request(app).get(imagePath).set('Origin', 'https://unapproved.example.test');
  assert.equal(cors.status, 403);
  assert.equal(cors.headers['cache-control'], policy);
  assert.equal(state.sessionsRead, 0);
  const chatPath = `/api/v1/tasks/${taskId}/chat/messages/${imageId}/attachments/${attachmentId}/download`;
  for (const path of [imagePath, attachmentPath, chatPath, `/api/v1/tasks/${taskId}/chat/messages`]) {
    for (const method of ['get', 'head']) {
      const response = await request(app)[method](path).set('Range', 'bytes=0-3');
      assert.equal(response.status, 401, path);
      assert.equal(response.headers['cache-control'], policy, path);
    }
  }
  const malformed = await authorized('get', '/api/v1/images/invalid/content');
  assert.equal(malformed.status, 400);
  assert.equal(malformed.headers['cache-control'], policy);
  state.visible = false;
  const lostScope = await authorized('get', imagePath);
  assert.equal(lostScope.status, 404);
  assert.equal(lostScope.headers['cache-control'], policy);
  assert.equal(state.mediaRead, 0);
  state.visible = true;
  state.published = false;
  const pending = await authorized('get', imagePath);
  assert.equal(pending.status, 409);
  assert.equal(pending.headers['cache-control'], policy);
  state.published = true;
  state.storageUp = false;
  const unavailable = await authorized('get', attachmentPath);
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers['cache-control'], policy);
});

it('preserva os padrões de cache e ETag fora das rotas privadas de mídia', async () => {
  const { app } = await fixture();
  const api = await request(app).get('/api/v1/');
  assert.equal(api.status, 200);
  assert.equal(api.headers['cache-control'], undefined);
  assert.match(api.headers.etag, /^W\//);
  const assetPath = await request(app).get('/assets/synthetic.png');
  assert.equal(assetPath.headers['cache-control'], undefined);
  // Assets are served outside this API. The harness confirms their independent policy.
  const express = (await import('express')).default;
  const publicServer = express();
  publicServer.get('/assets/synthetic.png', (_req, res) => res.set('Cache-Control', 'public, max-age=3600').send('synthetic asset'));
  publicServer.use(app);
  const asset = await request(publicServer).get('/assets/synthetic.png');
  assert.equal(asset.headers['cache-control'], 'public, max-age=3600');
  assert.equal(asset.status, 200);
});
