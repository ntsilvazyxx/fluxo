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
  const triggers = await connection.query(`SELECT TRIGGER_NAME name
    FROM information_schema.TRIGGERS
    WHERE TRIGGER_SCHEMA='seaf_hml_ref_block02'
    ORDER BY TRIGGER_NAME`);
  let repaired = 0;
  for (const trigger of triggers) {
    const [definition] = await connection.query(`SHOW CREATE TRIGGER \`seaf_hml_ref_block02\`.\`${trigger.name}\``);
    const sql = definition['SQL Original Statement'];
    const redefined = sql
      .replace(/^CREATE\s+DEFINER=`[^`]+`@`[^`]+`\s+/i,
        'CREATE DEFINER=`root`@`127.0.0.1` ');
    await connection.query(`DROP TRIGGER \`seaf_hml_ref_block02\`.\`${trigger.name}\``);
    await connection.query(redefined);
    repaired++;
  }
  console.log(JSON.stringify({ repaired, definer: 'root@127.0.0.1' }));
} finally {
  await connection.end();
}
