import fs from 'node:fs';
import mariadb from 'mariadb';
import { buildDatabaseConnection } from '../backend/src/infrastructure/database/connection-policy.js';

const ca = '.artifacts/hml-mariadb/tls-staging/ca.pem';
const admin = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/admin.json', 'utf8'));
const url = `mysql://${encodeURIComponent(admin.user)}:${encodeURIComponent(admin.password)}@127.0.0.1:3307/information_schema`;
const connection = await mariadb.createConnection({
  ...buildDatabaseConnection(url, { DB_TRANSPORT: 'tls', DB_TLS_CA_FILE: ca }),
  multipleStatements: false,
});
try {
  await connection.query(`REVOKE ALL PRIVILEGES, GRANT OPTION
    FROM 'seaf_hml_ref_app'@'127.0.0.1'`);
  await connection.query(`DROP USER IF EXISTS 'seaf_hml_ref_app'@'127.0.0.1'`);
  const [result] = await connection.query(`SELECT COUNT(*) count FROM mysql.user
    WHERE User='seaf_hml_ref_app' AND Host='127.0.0.1'`);
  if (Number(result.count) !== 0) throw new Error('Conta temporária ainda existe.');
  console.log(JSON.stringify({ runtimeAccount: 'revoked-and-dropped' }));
} finally {
  await connection.end();
}
