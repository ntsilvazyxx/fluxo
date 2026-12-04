import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';

const transfer = 'C:/Projetos/Fluxo-Transferencia';
const output = path.join(transfer, 'seaf_hml_ref_block02.sql');
const ca = path.resolve('.artifacts/hml-mariadb/tls-staging/ca.pem');
const admin = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/admin.json', 'utf8'));
fs.mkdirSync(transfer, { recursive: true });

const args = [
  '--no-defaults',
  '--protocol=TCP',
  '--host=127.0.0.1',
  '--port=3307',
  '--user=' + admin.user,
  '--ssl',
  '--ssl-verify-server-cert',
  '--ssl-ca=' + ca,
  '--single-transaction',
  '--routines',
  '--events',
  '--triggers',
  '--hex-blob',
  '--default-character-set=utf8mb4',
  '--skip-lock-tables',
  '--skip-add-locks',
  'seaf_hml_ref_block02',
];
const dump = spawnSync('C:/xampp/mysql/bin/mariadb-dump.exe', args, {
  env: { ...process.env, MYSQL_PWD: admin.password },
  encoding: 'buffer',
  maxBuffer: 128 * 1024 * 1024,
  windowsHide: true,
});
assert.equal(dump.status, 0, dump.stderr?.toString('utf8').slice(0, 1000));
const sql = dump.stdout;
assert(sql.includes(Buffer.from('-- MariaDB dump')));
assert(sql.toString('utf8').includes('CREATE TABLE'));
assert(sql.toString('utf8').includes('seaf_hml_ref_block02'));
fs.writeFileSync(output, sql, { flag: 'wx', mode: 0o600 });
const sha256 = createHash('sha256').update(sql).digest('hex');
console.log(JSON.stringify({
  path: output,
  bytes: sql.length,
  sha256,
}, null, 2));
