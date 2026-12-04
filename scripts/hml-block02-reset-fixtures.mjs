import assert from 'node:assert/strict';
import fs from 'node:fs';
import mariadb from 'mariadb';
import { buildDatabaseConnection } from '../backend/src/infrastructure/database/connection-policy.js';
import { hashPassword } from '../backend/src/shared/security/password.js';

const ca = '.artifacts/hml-mariadb/tls-staging/ca.pem';
const runtime = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/tls-staging/bloco02-runtime-account.json', 'utf8'));
const credentials = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/tls-staging/SDD-HML-00-acessos-aplicacao.json', 'utf8'));
const url = `mysql://${encodeURIComponent(runtime.user)}:${encodeURIComponent(runtime.password)}@127.0.0.1:3307/seaf_hml_ref_block02`;
const connection = await mariadb.createConnection({
  ...buildDatabaseConnection(url, { DB_TRANSPORT: 'tls', DB_TLS_CA_FILE: ca }),
  multipleStatements: false,
});
try {
  const profiles = ['ADMIN_MASTER', 'SECRETARY', 'MANAGER', 'TECHNICIAN'];
  for (const profile of profiles) {
    const credential = credentials[profile];
    const [row] = await connection.query(`SELECT u.id FROM users u
      JOIN roles r ON r.id=u.roleId
      WHERE r.code=? AND u.isActive=1 AND u.deletedAt IS NULL
      ORDER BY u.createdAt ASC LIMIT 1`, [profile]);
    assert(row?.id, `Conta sintética ausente para ${profile}`);
    const hash = await hashPassword(credential.password);
    await connection.query(`UPDATE users SET emailNormalized=?, passwordHash=?, version=version+1
      WHERE id=?`, [credential.email.trim().toLowerCase(), hash, row.id]);
  }
  console.log(JSON.stringify({ database: 'seaf_hml_ref_block02', fixturesReset: profiles.length }));
} finally {
  await connection.end();
}
