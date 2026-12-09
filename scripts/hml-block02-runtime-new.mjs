import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import mariadb from 'mariadb';
import { buildDatabaseConnection } from '../backend/src/infrastructure/database/connection-policy.js';

const ca = '.artifacts/hml-mariadb/tls-staging/ca.pem';
const admin = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/admin.json', 'utf8'));
const password = randomBytes(32).toString('hex');
const accountFile = '.artifacts/hml-mariadb/tls-staging/bloco02-runtime-v2.json';
const connection = await mariadb.createConnection({
  ...buildDatabaseConnection(`mysql://${encodeURIComponent(admin.user)}:${encodeURIComponent(admin.password)}@127.0.0.1:3307/information_schema`,
    { DB_TRANSPORT: 'tls', DB_TLS_CA_FILE: ca }),
  multipleStatements: false,
});
try {
  await connection.query(`CREATE USER IF NOT EXISTS 'seaf_hml_ref_app_v2'@'127.0.0.1'
    IDENTIFIED BY ? REQUIRE SSL`, [password]);
  await connection.query(`REVOKE ALL PRIVILEGES, GRANT OPTION
    FROM 'seaf_hml_ref_app_v2'@'127.0.0.1'`);
  await connection.query(`GRANT SELECT, INSERT, UPDATE, DELETE
    ON seaf_hml_ref_block02.* TO 'seaf_hml_ref_app_v2'@'127.0.0.1'`);
  fs.writeFileSync(accountFile, JSON.stringify({
    user: 'seaf_hml_ref_app_v2',
    password,
  }), { mode: 0o600 });
  console.log(JSON.stringify({ account: 'seaf_hml_ref_app_v2', database: 'seaf_hml_ref_block02' }));
} finally {
  await connection.end();
}
