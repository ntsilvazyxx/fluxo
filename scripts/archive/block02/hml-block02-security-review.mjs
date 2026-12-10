import fs from 'node:fs';
import mariadb from 'mariadb';
import { buildDatabaseConnection } from '../backend/src/infrastructure/database/connection-policy.js';

const ca = '.artifacts/hml-mariadb/tls-staging/ca.pem';
const runtime = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/tls-staging/bloco02-runtime-account.json', 'utf8'));
const url = `mysql://${encodeURIComponent(runtime.user)}:${encodeURIComponent(runtime.password)}@127.0.0.1:3307/seaf_hml_ref_block02`;
const connection = await mariadb.createConnection({
  ...buildDatabaseConnection(url, { DB_TRANSPORT: 'tls', DB_TLS_CA_FILE: ca }),
  multipleStatements: false,
});
try {
  const grants = await connection.query('SHOW GRANTS FOR CURRENT_USER');
  const triggers = await connection.query(`SELECT TRIGGER_NAME name, DEFINER definer
    FROM information_schema.TRIGGERS
    WHERE TRIGGER_SCHEMA=DATABASE()
    ORDER BY TRIGGER_NAME`);
  const structuralPrivileges = grants.map((row) => Object.values(row)[0]).filter((grant) =>
    /\b(CREATE|ALTER|DROP|REFERENCES|SUPER|FILE|PROCESS|GRANT OPTION|PROXY)\b/i.test(grant));
  const badDefiners = triggers.filter((trigger) => !String(trigger.definer).startsWith('seaf_hml_ref_app@'));
  if (structuralPrivileges.length || badDefiners.length) {
    console.log(JSON.stringify({ status: 'blocked', structuralPrivileges, badDefiners }, null, 2));
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({
      status: 'approved',
      grants: grants.map((row) => Object.values(row)[0]),
      triggerCount: triggers.length,
      badDefiners: 0,
    }, null, 2));
  }
} finally {
  await connection.end();
}
