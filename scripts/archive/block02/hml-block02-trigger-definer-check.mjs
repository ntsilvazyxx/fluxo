import fs from 'node:fs';
import mariadb from 'mariadb';
import { buildDatabaseConnection } from '../backend/src/infrastructure/database/connection-policy.js';

const ca = '.artifacts/hml-mariadb/tls-staging/ca.pem';
const admin = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/admin.json', 'utf8'));
const connection = await mariadb.createConnection({
  ...buildDatabaseConnection(`mysql://${encodeURIComponent(admin.user)}:${encodeURIComponent(admin.password)}@127.0.0.1:3307/seaf_hml_ref_block02`,
    { DB_TRANSPORT: 'tls', DB_TLS_CA_FILE: ca }),
  multipleStatements: false,
});
try {
  const rows = await connection.query(`SELECT TRIGGER_NAME name, DEFINER definer,
    EVENT_OBJECT_TABLE tableName
    FROM information_schema.TRIGGERS
    WHERE TRIGGER_SCHEMA='seaf_hml_ref_block02'
    ORDER BY TRIGGER_NAME`);
  const accountMissing = rows.some((row) => String(row.definer).startsWith('seaf_hml_ref_app@'));
  console.log(JSON.stringify({
    triggerCount: rows.length,
    definers: [...new Set(rows.map((row) => row.definer))],
    temporaryDefinerRemaining: accountMissing,
  }, null, 2));
} finally {
  await connection.end();
}
