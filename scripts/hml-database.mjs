import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, existsSync, openSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import mariadb from 'mariadb';
import { HML_DB_DIRECTORY, HML_DB_PORT, HML_DB_SERVER_ID, HmlGuardError, assertHmlServer, verifyHmlIdentity } from '../backend/src/config/hml.js';
import { buildDatabaseConnection } from '../backend/src/infrastructure/database/connection-policy.js';
import { createPrismaClient } from '../backend/src/infrastructure/database/prisma.js';
import { validateHmlSchema } from '../backend/src/infrastructure/database/hml-schema-versioned.js';

const directory = path.dirname(HML_DB_DIRECTORY);
const config = path.join(HML_DB_DIRECTORY, 'my.ini');
const serverPidFile = path.join(directory, 'mariadb.pid');
const owner = path.join(directory, 'owner.pid');
const launchLock = path.join(directory, 'launch.lock');
const address = '127.0.0.1';
const executable = 'C:/xampp/mysql/bin/mariadbd.exe';

function verifyOptions() {
  if (path.resolve(realpathSync(config)).toLowerCase() !== config.toLowerCase()) {
    throw new Error('O arquivo de opções do MariaDB HML precisa estar no diretório dedicado.');
  }
  const slash = (file) => file.replaceAll('\\', '/');
  const expected = [
    '[mysqld]', 'basedir=C:/xampp/mysql', `bind-address=${address}`, 'skip-name-resolve',
    `server-id=${HML_DB_SERVER_ID}`, 'socket=FluxoHml3307', 'skip-named-pipe',
    `pid-file=${slash(serverPidFile)}`, `log-error=${slash(path.join(directory, 'logs', 'mariadb.err'))}`,
    `tmpdir=${slash(path.join(directory, 'tmp'))}`, 'character-set-server=utf8mb4', 'collation-server=utf8mb4_unicode_ci',
    'innodb-buffer-pool-size=64M', 'max-connections=30', `datadir=${slash(HML_DB_DIRECTORY)}`,
    `port=${HML_DB_PORT}`, '[client]', `port=${HML_DB_PORT}`,
  ];
  const actual = readFileSync(config, 'utf8').trim().split(/\r?\n/);
  if (actual.length === expected.length + 4) {
    const tls = path.join(directory, 'tls-staging');
    const options = [['ssl-ca', 'ca.pem'], ['ssl-cert', 'server.pem'], ['ssl-key', 'server.key']];
    const additions = options.map(([key, file]) => {
      const expectedPath = path.join(tls, file);
      if (path.resolve(realpathSync(expectedPath)).toLowerCase() !== expectedPath.toLowerCase()) {
        throw new Error('Material TLS da HML deve permanecer na área dedicada.');
      }
      return key + '=' + slash(expectedPath);
    });
    expected.splice(expected.indexOf('[client]'), 0, ...additions, 'tls-version=TLSv1.2,TLSv1.3');
  }
  if (actual.length !== expected.length || actual.some((line, index) => line.trim() !== expected[index])) {
    throw new Error('Arquivo de opções do MariaDB HML diverge do provisionamento aprovado.');
  }
  for (const name of [path.join(directory, 'tmp'), path.join(directory, 'logs')]) {
    if (path.resolve(realpathSync(name)).toLowerCase() !== name.toLowerCase()) {
      throw new Error('Diretórios do MariaDB HML devem ser locais ao worktree.');
    }
  }
}

function hasListener() {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: address, port: HML_DB_PORT });
    socket.setTimeout(1000);
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('timeout', () => { socket.destroy(); reject(new Error('MariaDB HML não respondeu à sonda TCP.')); });
    socket.once('error', (error) => {
      if (error.code === 'ECONNREFUSED') resolve(false);
      else reject(new Error('Falha na sonda TCP da porta MariaDB HML.'));
    });
  });
}

export async function checkHmlDatabase({ schema = false } = {}) {
  const result = [];
  for (const [purpose, url] of [['application', process.env.DATABASE_URL], ['test', process.env.TEST_DATABASE_URL]]) {
    const client = createPrismaClient(url, { hmlTest: purpose === 'test' });
    try {
      result.push(await (schema ? validateHmlSchema(client, purpose) : verifyHmlIdentity(client, purpose)));
    } catch (error) {
      if (error instanceof HmlGuardError) throw error;
      throw new Error('Conexão MariaDB HML indisponível ou verificação recusada.');
    } finally { await client.$disconnect(); }
  }
  return result;
}

export async function startHmlDatabase() {
  verifyOptions();
  if (await hasListener()) {
    await checkHmlDatabase();
    return;
  }
  const claim = openSync(launchLock, 'wx');
  try {
    if (await hasListener()) { await checkHmlDatabase(); return; }
    if (existsSync(serverPidFile)) throw new Error('PID file da instância HML presente sem listener. Verifique o log antes de reiniciar.');
    const output = openSync(path.join(directory, 'logs', 'console.log'), 'a');
    let child;
    try {
      child = spawn(executable, [`--defaults-file=${config}`, '--standalone'], {
        cwd: directory, windowsHide: true, detached: true, stdio: ['ignore', output, output],
      });
      await once(child, 'spawn');
      child.unref();
      writeFileSync(owner, String(child.pid));
    } finally { closeSync(output); }
    for (let attempt = 0; attempt < 45 && child.exitCode === null; attempt++) {
      if (await hasListener()) { await checkHmlDatabase(); return; }
      await delay(200);
    }
    throw new Error('MariaDB HML não iniciou. Consulte o log dedicado.');
  } finally {
    closeSync(claim);
    unlinkSync(launchLock);
  }
}

export async function stopHmlDatabase() {
  if (!await hasListener()) return;
  verifyOptions();
  const pid = readFileSync(owner, 'utf8').trim();
  if (!/^[1-9]\d*$/.test(pid) || readFileSync(serverPidFile, 'utf8').trim() !== pid) {
    throw new Error('PID da instância MariaDB HML diverge do processo registrado.');
  }
  const { password } = JSON.parse(readFileSync(path.join(directory, 'shutdown.json'), 'utf8'));
  if (!/^[a-f0-9]{64}$/.test(password)) throw new Error('Credencial de parada da HML inválida.');
  const url = `mysql://seaf_hml_shutdown:${password}@${address}:${HML_DB_PORT}/mysql`;
  const { database: _database, ...options } = buildDatabaseConnection(url, process.env);
  const conn = await mariadb.createConnection({ ...options, connectTimeout: 2000 });
  try {
    const [server] = await conn.query(`SELECT @@port AS port, @@server_id AS instanceId,
      @@datadir AS dataDirectory, @@bind_address AS bindAddress, VERSION() AS version,
      CURRENT_USER() AS principal, @@pid_file AS pidFile`);
    assertHmlServer(server);
    if (server.principal !== 'seaf_hml_shutdown@127.0.0.1' ||
        path.resolve(server.pidFile).toLowerCase() !== serverPidFile.toLowerCase()) {
      throw new Error('Identidade incorreta para parada do MariaDB HML.');
    }
    await conn.query('SHUTDOWN');
  } finally { await conn.end(); }
  for (let attempt = 0; attempt < 40; attempt++) {
    if (!await hasListener() && !existsSync(serverPidFile)) {
      unlinkSync(owner);
      return;
    }
    await delay(250);
  }
  throw new Error('MariaDB HML ainda está encerrando. Confira o log dedicado.');
}
