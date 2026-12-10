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
  const [account] = await connection.query(`SELECT COUNT(*) count FROM mysql.user
    WHERE User='seaf_hml_ref_app' AND Host='127.0.0.1'`);
  await connection.query(`USE seaf_hml_ref_block02`);
  const triggers = await connection.query(`SELECT TRIGGER_NAME name, DEFINER definer
    FROM information_schema.TRIGGERS
    WHERE TRIGGER_SCHEMA='seaf_hml_ref_block02'
    ORDER BY TRIGGER_NAME`);
  const bad = triggers.filter((trigger) => {
    const definer = String(trigger.definer);
    return !['root@127.0.0.1', 'seaf_hml_ref_app@127.0.0.1', 'seaf_hml_ddl_test@127.0.0.1'].includes(definer);
  });
  console.log(JSON.stringify({
    runtimeAccountCount: Number(account.count),
    triggerCount: triggers.length,
    unexpectedDefiners: bad,
  }, null, 2));
} finally {
  await connection.end();
}
