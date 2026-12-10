import fs from 'node:fs';
import mariadb from 'mariadb';
import { randomUUID } from 'node:crypto';
import { buildDatabaseConnection } from '../backend/src/infrastructure/database/connection-policy.js';
import { hashPassword } from '../backend/src/shared/security/password.js';

const ca = '.artifacts/hml-mariadb/tls-staging/ca.pem';
const admin = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/admin.json', 'utf8'));
const credentials = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/tls-staging/SDD-HML-00-acessos-aplicacao.json', 'utf8'));
const connection = await mariadb.createConnection({
  ...buildDatabaseConnection(`mysql://${encodeURIComponent(admin.user)}:${encodeURIComponent(admin.password)}@127.0.0.1:3307/seaf_hml_ref_block02`,
    { DB_TRANSPORT: 'tls', DB_TLS_CA_FILE: ca }),
  multipleStatements: false,
});
try {
  for (const profile of ['ADMIN_MASTER', 'SECRETARY', 'MANAGER', 'TECHNICIAN']) {
    const [row] = await connection.query(`SELECT u.id FROM users u JOIN roles r ON r.id=u.roleId
      WHERE r.code=? AND u.isActive=1 AND u.deletedAt IS NULL ORDER BY u.createdAt ASC LIMIT 1`, [profile]);
    if (!row) throw new Error(`Missing synthetic profile ${profile}`);
    const hash = await hashPassword(credentials[profile].password);
    await connection.query(`UPDATE users SET emailNormalized=?, passwordHash=?, version=version+1
      WHERE id=?`, [credentials[profile].email, hash, row.id]);
  }

  const [team] = await connection.query(`SELECT tm.teamId id
    FROM team_managers tm JOIN users u ON u.id=tm.userId
    JOIN team_members mm ON mm.teamId=tm.teamId AND mm.leftAt IS NULL
    JOIN users technician ON technician.id=mm.userId
    JOIN roles tr ON tr.id=technician.roleId
    WHERE tr.code='TECHNICIAN' AND technician.emailNormalized='tecnico@fluxo.example.test'
      AND tm.endedAt IS NULL LIMIT 1`);
  if (!team) throw new Error('No shared manager-technician team');

  const [activeTasks] = await connection.query(`SELECT COUNT(*) count FROM tasks t
    JOIN task_cycles tc ON tc.id=t.currentCycleId
    WHERE t.teamId=? AND t.deletedAt IS NULL AND tc.closedAt IS NULL`, [team.id]);
  console.log(JSON.stringify({
    teamId: team.id,
    activeTaskCount: Number(activeTasks.count),
  }));
} finally {
  await connection.end();
}
