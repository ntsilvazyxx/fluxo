import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEnvFile } from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { checkHmlDatabase, startHmlDatabase, stopHmlDatabase } from './hml-database.mjs';
import { HmlGuardError, validateHmlApplication } from '../backend/src/config/hml.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const artifacts = join(root, '.artifacts');
const lock = join(artifacts, 'hml-service.lock');
const cli = fileURLToPath(import.meta.url);
const apiHealth = 'http://127.0.0.1:3011/api/v1/health/ready';
const webHealth = 'http://127.0.0.1:5174/login';
const services = {
  backend: { entry: 'backend/src/server.js', args: [], health: apiHealth },
  frontend: { entry: 'node_modules/vite/bin/vite.js', args: ['--host', '127.0.0.1', '--port', '5174', '--strictPort'], health: webHealth },
};

async function probe(url) {
  try { return (await fetch(url, { signal: AbortSignal.timeout(1000) })).status; }
  catch { return 0; }
}

function configure() {
  loadEnvFile(join(root, '.env'));
  validateHmlApplication();
}

function readLock() {
  if (!existsSync(lock)) return null;
  const id = readFileSync(lock, 'utf8');
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('Registro de serviços HML inválido.');
  return id;
}

async function supervise(id, frontendOnly) {
  if (readLock() !== id) throw new Error('Registro de serviços HML divergente.');
  const names = frontendOnly ? ['frontend'] : ['backend', 'frontend'];
  const children = [];
  const stopFile = join(artifacts, `hml-stop-${id}`);
  try {
    configure();
    for (const name of names) {
      const { entry, args, health } = services[name];
      if (await probe(health)) throw new Error(`A porta de ${name} já responde.`);
      const output = openSync(join(artifacts, `hml-${name}.log`), 'w');
      let child;
      try {
        child = spawn(process.execPath, [join(root, entry), ...args], {
          cwd: join(root, name), windowsHide: true, stdio: ['ignore', output, output, 'ipc'],
        });
      } finally { closeSync(output); }
      children.push(child);
      const exited = once(child, 'exit');
      void exited.catch(() => {});
      child.on('error', () => {});
      let ready = false;
      for (let i = 0; i < 40 && child.exitCode === null && !existsSync(stopFile); i++) {
        if (await probe(health) === 200 && child.exitCode === null) { ready = true; break; }
        await delay(250);
      }
      if (!ready) throw new Error(`HML ${name} sem prontidão. Consulte .artifacts/hml-${name}.log.`);
    }
    writeFileSync(join(artifacts, `hml-ready-${id}`), names.join(','), { flag:'wx' });
    while (!existsSync(stopFile) && children.every(child => child.exitCode === null)) await delay(300);
  } finally {
    for (const child of children) {
      if (!child.connected) continue;
      const exited = once(child, 'exit');
      child.disconnect();
      await Promise.race([exited, delay(2500)]);
      // The ChildProcess object identifies the exact direct child created by this supervisor.
      if (child.exitCode === null && child.signalCode === null) child.kill();
    }
    for (const file of [stopFile, join(artifacts, `hml-ready-${id}`), lock]) {
      if (existsSync(file)) unlinkSync(file);
    }
  }
}

async function start(frontendOnly) {
  configure();
  mkdirSync(artifacts, { recursive:true });
  const id = randomUUID();
  if (readLock()) throw new Error('HML já registrada. Use Stop-Hml.ps1 antes de reiniciar.');
  writeFileSync(lock, id, { flag:'wx' });
  const output = openSync(join(artifacts, 'hml-supervisor.log'), 'w');
  let child;
  try {
    child = spawn(process.execPath, [cli, 'supervise', id, ...(frontendOnly ? ['--frontend-only'] : [])], {
      cwd: root, detached: true, windowsHide: true, stdio: ['ignore', output, output],
    });
    await once(child, 'spawn');
    child.unref();
  } catch (error) {
    if (readLock() === id) unlinkSync(lock);
    throw error;
  } finally { closeSync(output); }
  const ready = join(artifacts, `hml-ready-${id}`);
  for (let i = 0; i < 110 && readLock() === id; i++) {
    if (existsSync(ready)) { console.info('HML ativa em http://localhost:5174/login'); return; }
    await delay(250);
  }
  throw new Error('HML sem prontidão. Consulte .artifacts/hml-supervisor.log e os logs dos serviços.');
}

async function stop() {
  const id = readLock();
  if (!id) { console.info('HML já encerrada.'); return; }
  writeFileSync(join(artifacts, `hml-stop-${id}`), '', { flag:'a' });
  for (let i = 0; i < 30 && readLock() === id; i++) await delay(250);
  if (readLock() === id) throw new Error('O supervisor não confirmou o encerramento.');
  console.info('HML encerrada.');
}

const mode = process.argv[2];
const frontendOnly = process.argv.includes('--frontend-only');
const databaseOnly = process.argv.includes('--database-only');
try {
  if (frontendOnly && databaseOnly) throw new Error('Selecione apenas um modo HML.');
  if (mode === 'start') {
    configure();
    if (!frontendOnly) {
      await startHmlDatabase();
      console.info('MariaDB HML ativo em 127.0.0.1:3307.');
    }
    if (!databaseOnly) {
      if (!frontendOnly) await checkHmlDatabase({ schema: true });
      await start(frontendOnly);
    }
  }
  else if (mode === 'supervise') await supervise(process.argv[3], frontendOnly);
  else if (mode === 'stop') {
    if (frontendOnly) {
      const id = readLock();
      const marker = id && join(artifacts, 'hml-ready-' + id);
      if (marker && (!existsSync(marker) || readFileSync(marker, 'utf8').split(',').includes('backend'))) {
        throw new Error('O supervisor tem um início em andamento ou um backend ativo. Use a parada completa.');
      }
    }
    if (!databaseOnly) await stop();
    if (!frontendOnly) {
      configure();
      const id = readLock();
      if (id) {
        const marker = join(artifacts, 'hml-ready-' + id);
        if (!existsSync(marker) || readFileSync(marker, 'utf8').split(',').includes('backend')) {
          throw new Error('Encerre o backend HML antes de parar apenas o banco.');
        }
      }
      await stopHmlDatabase();
      console.info('MariaDB HML encerrado.');
    }
  }
  else if (mode === 'validate') { configure(); console.info('Configuração estática HML aprovada.'); }
  else if (mode === 'health') {
    if (!frontendOnly) {
      configure();
      await checkHmlDatabase();
      console.info('MariaDB HML OK: 127.0.0.1:3307; as duas contas passaram na verificação.');
      if (!databaseOnly) {
        try { await checkHmlDatabase({ schema: true }); }
        catch (error) {
          console.error(error instanceof HmlGuardError ? error.message : 'Prontidão estrutural da HML indisponível.');
          process.exitCode = 1;
        }
      }
    }
    const id = readLock();
    const ready = id && join(artifacts, `hml-ready-${id}`);
    const running = ready && existsSync(ready) ? readFileSync(ready, 'utf8').split(',') : [];
    for (const name of databaseOnly ? [] : (frontendOnly ? ['frontend'] : ['frontend','backend'])) {
      const status = running.includes(name) ? await probe(services[name].health) : 0;
      console.info(`${name} HTTP ${status}`);
      if (status !== 200) process.exitCode = 1;
    }
  } else throw new Error('Operação HML inválida.');
} catch (error) {
  console.error(error instanceof HmlGuardError || (!error.sqlMessage && !(error instanceof SyntaxError)) ? error.message : 'Operação MariaDB HML recusada. Consulte o log dedicado.');
  process.exitCode = 1;
}
