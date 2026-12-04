import assert from 'node:assert/strict';
import fs from 'node:fs';
import mariadb from 'mariadb';
import { buildDatabaseConnection } from '../backend/src/infrastructure/database/connection-policy.js';
import { assertHmlServer } from '../backend/src/config/hml.js';

const ca = '.artifacts/hml-mariadb/tls-staging/ca.pem';
const admin = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/admin.json', 'utf8'));
const runtime = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/tls-staging/bloco02-runtime-account.json', 'utf8'));
const url = `mysql://${encodeURIComponent(admin.user)}:${encodeURIComponent(admin.password)}@127.0.0.1:3307/seaf_hml_ref_block02`;
const connection = await mariadb.createConnection({
  ...buildDatabaseConnection(url, { DB_TRANSPORT: 'tls', DB_TLS_CA_FILE: ca }),
  multipleStatements: false,
});
try {
  const [server] = await connection.query(`SELECT DATABASE() db, @@port port, @@server_id instanceId,
    @@bind_address bindAddress, @@datadir dataDirectory, VERSION() version`);
  assertHmlServer(server);
  await connection.query(`REVOKE ALL PRIVILEGES, GRANT OPTION
    FROM 'seaf_hml_ref_app'@'127.0.0.1'`);
  await connection.query(`CREATE USER IF NOT EXISTS 'seaf_hml_ref_app'@'127.0.0.1'
    IDENTIFIED BY ? REQUIRE SSL`, [runtime.password]);
  await connection.query(`GRANT SELECT, INSERT, UPDATE, DELETE
    ON \`seaf_hml_ref_block02\`.* TO 'seaf_hml_ref_app'@'127.0.0.1'`);
  await connection.query(`GRANT TRIGGER ON \`seaf_hml_ref_block02\`.*
    TO 'seaf_hml_ref_app'@'127.0.0.1'`);
  const triggers = await connection.query(`SELECT TRIGGER_NAME name
    FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA='seaf_hml_ref_block02'`);
  for (const trigger of triggers) {
    const [definition] = await connection.query(`SHOW CREATE TRIGGER \`seaf_hml_ref_block02\`.\`${trigger.name}\``);
    const sql = definition['SQL Original Statement'];
    const redefined = sql.replace(/^CREATE\s+DEFINER=`[^`]+`@`[^`]+`\s+/i,
      'CREATE DEFINER=`seaf_hml_ref_app`@`127.0.0.1` ');
    await connection.query(`DROP TRIGGER \`seaf_hml_ref_block02\`.\`${trigger.name}\``);
    await connection.query(redefined);
  }
  const [visible] = await connection.query(`SELECT COUNT(*) count FROM information_schema.SCHEMATA
    WHERE SCHEMA_NAME='seaf_hml_ref_block02'`);
  assert.equal(Number(visible.count), 1);
  console.log(JSON.stringify({ account: runtime.user, database: 'seaf_hml_ref_block02', status: 'ready' }));
} finally {
  await connection.end();
}
