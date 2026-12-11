import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { it } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createTaskFileScanner } from '../../src/modules/attachments/task-file-scanner.js';
import { createTaskFileStorage } from '../../src/modules/attachments/task-file-storage.js';
import { signAccessToken } from '../../src/shared/security/tokens.js';

const fixturePng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==', 'base64');
const maxBytes = 128;
const image = (size = maxBytes) => Buffer.concat([fixturePng, Buffer.alloc(size - fixturePng.length)]);
const [actorId, outsiderId, sessionId, taskId, cycleId, teamId] = Array.from({ length: 6 }, () => randomUUID());
const unavailable = (error) => error.code === 'TASK_FILE_STORAGE_UNAVAILABLE';

function matches(row, where = {}) {
  return Object.entries(where).every(([field, value]) => {
    if (field === 'OR') return value.some((condition) => matches(row, condition));
    if (value != null && typeof value === 'object') {
      if (Object.hasOwn(value, 'in')) return value.in.includes(row[field]);
      if (Object.hasOwn(value, 'gt')) return row[field] > value.gt;
      if (Object.hasOwn(value, 'lte')) return row[field] != null && row[field] <= value.lte;
      return row[field] != null && matches(row[field], value);
    }
    return row[field] === value;
  });
}

async function fixture(t, { configOverride = {}, hooks = {} } = {}) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'seaf-task-files-test-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 's04'));
  await writeFile(path.join(root, '.seaf-task-files-volume'), 'synthetic-test-volume');
  const storage = createTaskFileStorage(root, 'synthetic-test-volume');
  storage.capacity = async () => ({ total: 100_000n, free: 100_000n });
  const config = {
    jwtAccessSecret: 'test-only-signing-key-which-is-never-deployed',
    accessTokenTtlSeconds: 900, mailEnabled: false,
    attachmentTechnicalMaxBytes: maxBytes, taskFileImageMaxBytes: maxBytes,
    taskFilePhysicalBytes: '90000', taskFilePhysicalMarginBytes: '1000', taskFileLegacyBytes: '0',
    ...configOverride,
  };
  const task = { id: taskId, teamId, currentCycleId: cycleId, deletedAt: null, parentCycleId: null };
  const cycle = {
    id: cycleId, taskId, cycleNumber: 1, status: 'IN_PROGRESS', closedAt: null, version: 1,
    assignments: [{ userId: actorId, endedAt: null }], requests: [],
  };
  const state = { taskFile: [], taskFileBinary: [], stagedUpload: [], taskAttachment: [], taskImage: [], idempotencyKey: [] };
  let queue = Promise.resolve();
  const repository = (draft) => {
    const db = {};
    for (const name of Object.keys(state)) {
      const list = draft[name];
      const view = (row) => {
        if (name !== 'taskAttachment' && name !== 'taskImage') return row;
        return {
          ...row, deletedAt: row.deletedAt ?? null,
          cycle: { ...cycle, task: draft === state ? task : { ...task } },
          uploadedBy: { id: row.uploadedById, name: 'Usuário fictício' },
        };
      };
      const selected = (where) => list.filter((row) => matches(view(row), where));
      const modify = (row, changes) => Object.assign(row, changes);
      db[name] = {
        findMany: async ({ where, take, select }) => selected(where).slice(0, take).map((row) => {
          if (!select?.binary) return view(row);
          const binary = draft.taskFileBinary.find(({ taskFileId }) => taskFileId === row.id);
          assert.equal(select.binary.select.content, undefined);
          return { ...row, binary: binary ? {
            taskFileId: binary.taskFileId, stagingPending: binary.stagingPending,
          } : null };
        }),
        findFirst: async ({ where }) => selected(where).map(view)[0] ?? null,
        findUnique: async ({ where }) => selected(where).map(view)[0] ?? null,
        count: async ({ where }) => selected(where).length,
        aggregate: async ({ where }) => {
          const chosen = selected(where);
          return { _sum: { sizeBytes: chosen.reduce((sum, row) => sum + row.sizeBytes, 0n) }, _count: { _all: chosen.length } };
        },
        create: async ({ data }) => {
          if (hooks.failModel === name) throw new Error('Erro fictício de persistência');
          const row = { ...data };
          list.push(row);
          return view(row);
        },
        update: async ({ where, data }) => {
          const key = where.actorId_key ?? where;
          return view(modify(selected(key)[0], data));
        },
        updateMany: async ({ where, data }) => {
          const chosen = selected(where);
          chosen.forEach((row) => modify(row, data));
          return { count: chosen.length };
        },
        deleteMany: async ({ where }) => {
          let count = 0;
          for (const row of selected(where)) {
            list.splice(list.indexOf(row), 1);
            count += 1;
          }
          return { count };
        },
      };
    }
    return db;
  };
  const subject = (roleCode, id) => ({ id, role: { code: roleCode }, isActive: true, deletedAt: null });
  const fixtures = {
    userSession: { findFirst: async ({ where }) => ({
      expiresAt: new Date(Date.now() + 3600_000), lastActivityAt: new Date(),
      user: where.userId === actorId ? subject('TECHNICIAN', actorId) : subject('MANAGER', outsiderId),
    }) },
    task: { findFirst: async ({ where }) => matches(task, where) ? task : null },
    taskCycle: { findUnique: async ({ where }) => matches(cycle, where) ? cycle : (where.id === task.parentCycleId ? hooks.parent : null) },
    taskAssignment: { findFirst: async ({ where }) => where.userId === actorId ? { id: 'assignment-test' } : null },
    teamManager: { findFirst: async () => null },
    auditEvent: { create: async () => {} },
    $queryRaw: async () => [{ id: 1, count: 3, bytes: 64 * 1024 * 1024 }],
  };
  const prisma = { ...fixtures };
  for (const name of Object.keys(state)) {
    const model = {};
    for (const method of Object.keys(repository(state)[name])) {
      model[method] = (...args) => repository(state)[name][method](...args);
    }
    prisma[name] = model;
  }
  prisma.$transaction = async (operation) => {
    const pending = queue;
    const gate = Promise.withResolvers();
    queue = gate.promise;
    await pending;
    const draft = structuredClone(state);
    try {
      const result = await operation({ ...fixtures, ...repository(draft) });
      Object.assign(state, draft);
      return result;
    } finally {
      gate.resolve();
    }
  };
  const scanner = { scan: async (...args) => hooks.scan ? hooks.scan(...args) : { result: 'CLEAN' } };
  const app = createApp({ prisma, config, taskFileStorage: storage, taskFileScanner: scanner });
  const secondApp = createApp({ prisma, config, taskFileStorage: storage, taskFileScanner: scanner });
  const john = await signAccessToken({ userId: actorId, sessionId, roleCode: 'TECHNICIAN' }, config);
  const outsider = await signAccessToken({ userId: outsiderId, sessionId, roleCode: 'MANAGER' }, config);
  const url = '/api/v1/task-uploads';
  return {
    app, state, task, hooks, prisma, files: app.locals.taskFiles, storage, root,
    disk: () => readdir(path.join(root, 's04')),
    stage: (bytes = image(), name = 'benign.png') => request(app).post(`${url}/staged`).auth(john, { type: 'bearer' }).attach('attachment', bytes, name),
    stageOnSecondInstance: () => request(secondApp).post(`${url}/staged`).auth(john, { type: 'bearer' }).attach('attachment', image(), 'benign.png'),
    publish: (id) => request(app).post(`${url}/tasks/${taskId}/attachments`).auth(john, { type: 'bearer' }).send({ stagedIds: [id], expectedVersion: 1 }),
    gallery: () => request(app).post(`/api/v1/tasks/${taskId}/images`).auth(john, { type: 'bearer' })
      .set('Idempotency-Key', randomUUID()).field('expectedVersion', '1').attach('image', image(), 'benign.png'),
    download: (id, token = john) => request(app).get(`${url}/${id}/content`).auth(token, { type: 'bearer' }),
    downloadImage: (id) => request(app).get(`/api/v1/images/${id}/content`).auth(john, { type: 'bearer' }),
    list: () => request(app).get(`${url}/tasks/${taskId}`).auth(john, { type: 'bearer' }),
    remove: (id) => request(app).delete(`${url}/${id}`).auth(john, { type: 'bearer' }),
    cancel: (id, token = john) => request(app).delete(`${url}/staged/${id}`).auth(token, { type: 'bearer' }),
    auth: { john, outsider },
  };
}

it('aceita arquivo no limite exato, publica bytes inspecionados e nega acesso fora do escopo', async (t) => {
  const db = await fixture(t);
  const staged = await db.stage();
  assert.equal(staged.status, 201, staged.text);
  assert.equal(staged.body.data.sizeBytes, maxBytes);
  assert.equal((await db.download(staged.body.data.id)).status, 404);
  const publish = await db.publish(staged.body.data.id);
  assert.equal(publish.status, 201, publish.text);
  const [{ id }] = publish.body.data.attachments;
  const downloaded = await db.download(id);
  assert.equal(downloaded.status, 200);
  assert.deepEqual(downloaded.body, image());
  assert.equal((await db.download(id, db.auth.outsider)).status, 404);
  db.task.deletedAt = new Date();
  assert.equal((await db.list()).status, 404);
  assert.equal((await db.download(id)).status, 404);
  assert.equal((await db.remove(id)).status, 404);
});

it('publica anexos e imagens em MariaDB, limpa staging e mantém autorização e metadados', async (t) => {
  const db = await fixture(t, { configOverride: { attachmentStorageDriver: 'database', imageStorageDriver: 'database' } });
  const staged = await db.stage();
  const attachment = await db.publish(staged.body.data.id);
  assert.equal(attachment.status, 201, attachment.text);
  const [{ id }] = attachment.body.data.attachments;
  const picture = await db.gallery();
  assert.equal(picture.status, 201, picture.text);
  assert.equal(db.state.taskFileBinary.length, 2);
  assert.equal((await db.disk()).length, 2);
  await db.files.reconcile();
  assert.deepEqual(await db.disk(), []);
  assert.ok(db.state.taskFileBinary.every((row) => !row.stagingPending));
  assert.equal((await db.list()).body.data.attachments[0].verificationStatus, 'VERIFIED');
  assert.deepEqual((await db.download(id)).body, image());
  assert.deepEqual((await db.downloadImage(db.state.taskImage[0].id)).body, image());
  assert.equal((await db.download(id, db.auth.outsider)).status, 404);
  db.state.taskFileBinary[0].content[0] ^= 1;
  assert.equal((await db.download(id)).status, 503);
});

it('reverte publicação quando o binário falha e preserva o staging para retomada', async (t) => {
  const db = await fixture(t, { configOverride: { attachmentStorageDriver: 'database' }, hooks: { failModel: 'taskAttachment' } });
  const staged = await db.stage();
  const id = staged.body.data.id;
  assert.equal((await db.publish(id)).status, 500);
  assert.equal(db.state.taskFileBinary.length, 0);
  assert.equal(db.state.taskFile[0].state, 'STAGED');
  assert.equal((await db.disk()).length, 1);
  db.hooks.failModel = undefined;
  assert.equal((await db.publish(id)).status, 201);
});

it('serve anexo de diligência pelo mesmo binário após confirmar o destinatário', async (t) => {
  const db = await fixture(t, { configOverride: { attachmentStorageDriver: 'database' } });
  const staged = await db.stage();
  const result = await db.publish(staged.body.data.id);
  assert.equal(result.status, 201, result.text);
  const [attachment] = db.state.taskAttachment;
  const diligenceId = randomUUID();
  db.prisma.taskDiligenceAttachment = {
    findFirst: async ({ where }) => (
      where.event.diligence.recipientId === actorId && where.event.diligence.id === diligenceId &&
      where.attachmentId === attachment.id ? { attachment } : null
    ),
  };
  await db.files.reconcile();
  const url = `/api/v1/tasks/diligences/inbox/${diligenceId}/attachments/${attachment.id}`;
  const response = await request(db.app).get(url).auth(db.auth.john, { type: 'bearer' });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, image());
  assert.equal((await request(db.app).get(url).auth(db.auth.outsider, { type: 'bearer' })).status, 404);
});

it('bloqueia excesso durante upload chunked sem comprimento declarado e limpa falhas de validação', async (t) => {
  const db = await fixture(t);
  const server = db.app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));
  const prefix = '--local-test-boundary\r\nContent-Disposition: form-data; name="attachment"; filename="benign.png"\r\nContent-Type: image/png\r\n\r\n';
  const status = await new Promise((resolve, reject) => {
    const req = httpRequest({
      host: '127.0.0.1', port: server.address().port, path: '/api/v1/task-uploads/staged', method: 'POST',
      headers: { authorization: `Bearer ${db.auth.john}`, 'content-type': 'multipart/form-data; boundary=local-test-boundary' },
    }, (res) => { res.resume(); res.once('end', () => resolve(res.statusCode)); });
    req.on('error', reject);
    req.write(prefix);
    req.write(image(maxBytes + 1));
    req.end('\r\n--local-test-boundary--\r\n');
  });
  assert.equal(status, 413);
  assert.equal((await db.stage(image(), 'benign.pdf')).status, 422);
  assert.deepEqual(await db.disk(), []);
  assert.equal(db.state.taskFile.length, 0);
});

it('mantém cotas compartilhadas entre serviços e contabiliza retenção física após exclusão lógica', async (t) => {
  const db = await fixture(t, { configOverride: { taskFileGlobalStagingBytes: maxBytes, taskFileTaskCount: 1, taskFilePhysicalBytes: '1256' } });
  const [a, b] = await Promise.all([db.stage(), db.stageOnSecondInstance()]);
  assert.deepEqual([a.status, b.status].sort(), [201, 429]);
  const first = (a.status === 201 ? a : b).body.data.id;
  const publication = await db.publish(first);
  const [{ id }] = publication.body.data.attachments;
  assert.equal((await db.gallery()).status, 429);
  assert.equal((await db.remove(id)).status, 200);
  const gallery = await db.gallery();
  assert.equal(gallery.status, 201, gallery.text);
  assert.equal((await db.downloadImage(gallery.body.data.image.id)).status, 200);
  assert.equal((await db.stage()).status, 429);
  assert.equal(db.state.taskFile.filter((row) => row.state === 'PUBLISHED').length, 2);
  assert.equal((await db.disk()).length, 2);
});

it('aplica o limite por usuário às reservas e conserva dez imagens por ciclo', async (t) => {
  const db = await fixture(t);
  const reservations = await Promise.all([db.files.reserve(actorId, maxBytes), db.files.reserve(actorId, maxBytes)]);
  await assert.rejects(db.files.reserve(actorId, maxBytes), { code: 'TASK_FILE_QUOTA_EXCEEDED' });
  for (const { id } of reservations) await db.files.discard(id);
  db.state.taskImage.push(...Array.from({ length: 10 }, () => ({
    id: randomUUID(), cycleId, uploadedById: actorId, sizeBytes: 128n, deletedAt: null,
  })));
  const extra = await db.gallery();
  assert.equal(extra.status, 422);
  assert.equal(extra.body.error.code, 'IMAGE_LIMIT_REACHED');
  assert.equal(db.state.taskImage.length, 10);
  assert.deepEqual(await db.disk(), []);
});

it('libera a reserva e remove o arquivo parcial após desconexão', async (t) => {
  const db = await fixture(t);
  const writing = Promise.withResolvers();
  const originalReceive = db.storage.receive;
  db.storage.receive = (...args) => {
    writing.resolve();
    return originalReceive(...args);
  };
  const server = db.app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));
  const client = httpRequest({
    host: '127.0.0.1', port: server.address().port, path: '/api/v1/task-uploads/staged', method: 'POST',
    headers: { authorization: `Bearer ${db.auth.john}`, 'content-type': 'multipart/form-data; boundary=local-test-boundary' },
  });
  client.on('error', () => {});
  t.after(() => client.destroy());
  client.write('--local-test-boundary\r\nContent-Disposition: form-data; name="attachment"; filename="benign.png"\r\n\r\n');
  client.write(image().subarray(0, 64));
  await writing.promise;
  client.destroy();
  for (let attempts = 0; attempts < 80 && db.state.taskFile.length; attempts += 1) await delay(10);
  assert.equal(db.state.taskFile.length, 0);
  assert.deepEqual(await db.disk(), []);
});

it('limita scanners entre instâncias e recusa arquivo alterado durante inspeção', async (t) => {
  const scanning = Promise.withResolvers();
  const release = Promise.withResolvers();
  const db = await fixture(t, {
    configOverride: { taskFileScanners: 1 },
    hooks: { scan: async (filePath) => {
      scanning.resolve();
      await release.promise;
      await writeFile(filePath, Buffer.alloc(maxBytes));
      return { result: 'CLEAN' };
    } },
  });
  const expiredReservation = {
    id: randomUUID(), uploadedById: actorId, sizeBytes: BigInt(maxBytes),
    state: 'SCANNING', expiresAt: new Date(Date.now() - 60_000),
  };
  db.state.taskFile.push(expiredReservation);
  const first = db.stage().then((response) => response);
  try {
    const started = await Promise.race([scanning.promise.then(() => true), first.then(() => false)]);
    assert.equal(started, true);
    const second = await db.stageOnSecondInstance();
    assert.equal(second.status, 429);
    assert.equal(second.body.error.code, 'TASK_FILE_SCANNER_BUSY');
  } finally {
    release.resolve();
  }
  assert.equal((await first).status, 503);
  assert.deepEqual(db.state.taskFile, [expiredReservation]);
  assert.equal(db.state.stagedUpload.length, 0);
  assert.deepEqual(await db.disk(), []);
});

it('trata cancelamento, falha de persistência, objeto perdido e reserva órfã expirada', async (t) => {
  const db = await fixture(t);
  db.hooks.failModel = 'stagedUpload';
  assert.equal((await db.stage()).status, 500);
  assert.deepEqual(await db.disk(), []);
  db.hooks.failModel = undefined;
  const staged = await db.stage();
  assert.equal((await db.cancel(staged.body.data.id, db.auth.outsider)).status, 404);
  assert.equal((await db.cancel(staged.body.data.id)).status, 204);
  assert.deepEqual(await db.disk(), []);
  const missing = await db.stage();
  await db.storage.remove(db.state.taskFile[0].storageKey);
  assert.equal((await db.publish(missing.body.data.id)).status, 503);
  assert.equal(db.state.taskAttachment.length, 0);
  db.state.taskFile[0].expiresAt = new Date(0);
  await db.files.reconcile();
  assert.equal(db.state.taskFile.length, 0);
  assert.equal(db.state.stagedUpload.at(-1).status, 'EXPIRED');
});

it('preserva legado como pendente e bloqueia conteúdo direto sem registro de publicação', async (t) => {
  const db = await fixture(t);
  const legacy = {
    id: randomUUID(), cycleId, uploadedById: actorId, storageKey: 'legacy/original.png',
    checksum: '0'.repeat(64), sizeBytes: 128n, originalName: 'original.png', mimeType: 'image/png',
  };
  db.state.taskAttachment.push(legacy);
  db.state.taskImage.push({ ...legacy, id: randomUUID() });
  const list = await db.list();
  assert.equal(list.body.data.attachments[0].verificationStatus, 'PENDING');
  assert.equal(list.body.data.attachments[0].storageKey, undefined);
  assert.equal((await db.download(legacy.id)).status, 409);
  assert.equal((await db.downloadImage(db.state.taskImage[0].id)).status, 409);
});

it('subtarefa histórica não aceita publicação quando o ciclo pai está encerrado', async (t) => {
  const db = await fixture(t);
  db.task.parentCycleId = randomUUID();
  db.hooks.parent = { id: db.task.parentCycleId, taskId: randomUUID(), closedAt: new Date() };
  const stage = await db.stage();
  const response = await db.publish(stage.body.data.id);
  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'PARENT_CYCLE_CLOSED');
  assert.equal(db.state.taskFile[0].state, 'STAGED');
});

it('scanner bloqueia arquivos e libera reserva na indisponibilidade ou na configuração física ausente', async (t) => {
  const db = await fixture(t, { hooks: { scan: async () => ({ result: 'INFECTED' }) } });
  assert.equal((await db.stage()).status, 422);
  assert.deepEqual(await db.disk(), []);
  const disabled = await fixture(t, { configOverride: { taskFilePhysicalBytes: undefined } });
  await assert.rejects(disabled.files.reserve(actorId, maxBytes), unavailable);
  assert.equal((await disabled.stage()).status, 503);
  assert.deepEqual(await disabled.disk(), []);
});

it('adaptador só aceita inspeção completa e bloqueia saída sem prova, ameaça, erro e timeout', async () => {
  const filePath = path.join('benign-fixture', 'file.png');
  const mocked = ({ code = 0, output, spawnError, stall, pending } = {}) => (_command, args) => {
    assert.ok(args.includes('--alert-exceeds-max=yes'));
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => { queueMicrotask(() => child.emit('close', null)); return true; };
    queueMicrotask(() => {
      if (spawnError) return child.emit('error', new Error('Fictício'));
      if (stall) return;
      if (output) child.stdout.write(output);
      if (pending) child.stderr.write('diagnóstico fictício');
      child.emit('close', code);
    });
    return child;
  };
  const scan = (result) => createTaskFileScanner({ command: 'synthetic', databasePath: '', spawnProcess: mocked(result) })
    .scan(filePath, { maxBytes, timeoutMs: 20 });
  const complete = `${filePath}: OK\nScanned files: 1\nInfected files: 0\n`;
  assert.deepEqual(await scan({ output: complete }), { result: 'CLEAN' });
  await assert.rejects(scan({ output: 'Scanned files: 0\nInfected files: 0' }), { code: 'TASK_FILE_SCAN_INCONCLUSIVE' });
  await assert.rejects(scan({ output: complete + 'Warning: a file was skipped\n' }), { code: 'TASK_FILE_SCAN_INCONCLUSIVE' });
  await assert.rejects(scan({ code: 1 }), { code: 'TASK_FILE_SCAN_BLOCKED' });
  await assert.rejects(scan({ code: 2 }), { code: 'TASK_FILE_SCAN_INCONCLUSIVE' });
  await assert.rejects(scan({ output: complete, pending: true }), { code: 'TASK_FILE_SCAN_INCONCLUSIVE' });
  await assert.rejects(scan({ spawnError: true }), { code: 'TASK_FILE_SCAN_UNAVAILABLE' });
  await assert.rejects(scan({ stall: true }), { code: 'TASK_FILE_SCAN_TIMEOUT' });
});

it('anexos legados: scanner habilitado falha fechado quando indisponível (503)', async (t) => {
  const scanner = createTaskFileScanner({
    command: 'synthetic',
    databasePath: '',
    spawnProcess() {
      const child = new EventEmitter();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      queueMicrotask(() => child.emit('error', new Error('ENOENT')));
      return child;
    },
  });
  const db = await fixture(t, { hooks: { scan: (...args) => scanner.scan(...args) } });
  const response = await db.stage();
  assert.equal(response.status, 503);
  assert.equal(response.body.error.code, 'ATTACHMENT_SCANNER_UNAVAILABLE');
  assert.equal(db.state.stagedUpload.length, 0);
  assert.deepEqual(await db.disk(), []);
});
