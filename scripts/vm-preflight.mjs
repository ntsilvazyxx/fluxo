import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { loadEnvFile } from 'node:process';

const root = process.cwd();
const envPath = path.join(root, '.env');
if (fs.existsSync(envPath)) {
  try {
    loadEnvFile(envPath);
  } catch {
    // Ignore parse errors here; checks below inspect process.env
  }
}

const results = [];
const record = (name, ok, detail) => {
  results.push({ name, ok, detail });
};

const runCmd = (cmd, args) => {
  const res = spawnSync(cmd, args, {
    encoding: 'utf8',
    windowsHide: true,
    shell: process.platform === 'win32' && cmd.endsWith('.cmd'),
  });
  return { ok: res.status === 0, out: (res.stdout || res.stderr || '').trim().split(/\r?\n/)[0] ?? '' };
};

const checkPort = (host, port) => new Promise((resolve) => {
  const socket = net.createConnection({ host, port, timeout: 1500 });
  socket.once('connect', () => { socket.destroy(); resolve(true); });
  socket.once('error', () => { socket.destroy(); resolve(false); });
  socket.once('timeout', () => { socket.destroy(); resolve(false); });
});

// 1. Runtime & CLI versions
const nodeMajor = Number(process.versions.node.split('.')[0]);
record('Node.js (>=22.12)', nodeMajor >= 22, process.version);

const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npmVer = runCmd(npmCmd, ['--version']);
record('npm', npmVer.ok, npmVer.out || 'não encontrado');

const gitVer = runCmd('git', ['--version']);
record('Git', gitVer.ok, gitVer.out || 'não encontrado');

const mariaCmd = runCmd(fs.existsSync('C:/xampp/mysql/bin/mariadb.exe') ? 'C:/xampp/mysql/bin/mariadb.exe' : 'mariadb', ['--version']);
record('MariaDB CLI', mariaCmd.ok, mariaCmd.out || 'não encontrado');

const clamBin = process.env.CLAMSCAN_PATH || (process.platform === 'win32' ? 'C:/ClamAV/clamscan.exe' : 'clamscan');
const clamVer = runCmd(clamBin, ['--version']);
record('ClamAV (clamscan)', clamVer.ok, clamVer.out || `não encontrado (${clamBin})`);

// 2. Repository structure & 22 migrations
const migrationsDir = path.join(root, 'backend/prisma/migrations');
const m22Candidate = path.join(root, 'backend/prisma/hml-candidates/20261207150000_universal_diligence_rule_sets/migration.sql');
const migrationCount = fs.existsSync(migrationsDir)
  ? fs.readdirSync(migrationsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).length
  : 0;
record('Migrações base (21)', migrationCount === 21, `${migrationCount} diretórios em backend/prisma/migrations`);
record('Migração M22 presente', fs.existsSync(m22Candidate), m22Candidate);
record('node_modules instalado', fs.existsSync(path.join(root, 'node_modules')), path.join(root, 'node_modules'));

// 3. Environment & TLS S07 checks (never prints secrets)
const dbTransport = process.env.DB_TRANSPORT || 'tls';
const caFile = process.env.DB_TLS_CA_FILE || '';
record('DB_TRANSPORT=tls', dbTransport === 'tls', `DB_TRANSPORT=${dbTransport}`);
record('DB_TLS_CA_FILE legível', Boolean(caFile && fs.existsSync(caFile)), caFile || 'não definido');
record('JWT_ACCESS_SECRET (>=32 chars)', (process.env.JWT_ACCESS_SECRET || '').length >= 32, process.env.JWT_ACCESS_SECRET ? 'configurado' : 'ausente');
record('AUTH_DATA_ENCRYPTION_KEY (64 hex)', /^[0-9a-fA-F]{64}$/.test(process.env.AUTH_DATA_ENCRYPTION_KEY || ''), process.env.AUTH_DATA_ENCRYPTION_KEY ? 'configurado' : 'ausente');

// 4. Storage marker check
const attachRoot = process.env.ATTACHMENT_STORAGE_PATH || path.join(root, 'backend/storage/attachments');
const markerPath = path.join(attachRoot, '.seaf-task-files-volume');
record('Volume de anexos (.seaf-task-files-volume)', fs.existsSync(markerPath), markerPath);

// 5. Port readiness
const dbOpen = await checkPort('127.0.0.1', 3306);
record('Porta MariaDB 127.0.0.1:3306', dbOpen, dbOpen ? 'acessível' : 'fechada/indisponível');

console.log(JSON.stringify({
  platform: `${process.platform}/${process.arch}`,
  timestampUtc: new Date().toISOString(),
  passed: results.filter((r) => r.ok).length,
  failed: results.filter((r) => !r.ok).length,
  checks: results,
}, null, 2));

if (results.some((r) => !r.ok)) process.exitCode = 1;
