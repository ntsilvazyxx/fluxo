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
  const definers = await connection.query(`SELECT DISTINCT DEFINER FROM information_schema.TRIGGERS
    WHERE TRIGGER_SCHEMA='seaf_hml_ref_block02'`);
  const tasks = await connection.query(`SELECT t.id taskId,t.publicNumber,t.teamId,
    tc.id cycleId,tc.status,tc.version,a.id assignmentId,a.userId
    FROM tasks t JOIN task_cycles tc ON tc.id=t.currentCycleId
    LEFT JOIN task_assignments a ON a.cycleId=tc.id AND a.endedAt IS NULL
    LIMIT 20`);
  const users = await connection.query(`SELECT u.id,u.emailNormalized,u.isActive,r.code roleCode,
    u.deletedAt
    FROM users u JOIN roles r ON r.id=u.roleId
    ORDER BY r.code,u.emailNormalized`);
  console.log(JSON.stringify({ definers, tasks, users }, (_key, value) =>
    typeof value === 'bigint' ? String(value) : value, 2));
} finally {
  await connection.end();
}
