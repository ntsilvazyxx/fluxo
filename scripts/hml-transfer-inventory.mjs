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
  const [counts] = await connection.query(`SELECT
    (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()) tablesCount,
    (SELECT COUNT(DISTINCT TABLE_NAME, INDEX_NAME) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE()) indexesCount,
    (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE()) constraintsCount,
    (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE()) fks,
    (SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()) triggersCount,
    (SELECT COUNT(*) FROM _prisma_migrations) migrationsCount`);
  const [charset] = await connection.query(`SELECT DEFAULT_CHARACTER_SET_NAME charset,
    DEFAULT_COLLATION_NAME collation
    FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=DATABASE()`);
  const triggers = await connection.query(`SELECT DISTINCT DEFINER definer
    FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()`);
  const routines = await connection.query(`SELECT ROUTINE_TYPE routineType, COUNT(*) count
    FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE()
    GROUP BY ROUTINE_TYPE`);
  const [events] = await connection.query(`SELECT COUNT(*) count
    FROM information_schema.EVENTS WHERE EVENT_SCHEMA=DATABASE()`);
  const migrations = await connection.query(`SELECT migration_name name, checksum,
    finished_at finishedAt, rolled_back_at rolledBackAt, applied_steps_count steps
    FROM _prisma_migrations ORDER BY started_at,migration_name`);
  const output = {
    counts: Object.fromEntries(Object.entries(counts).map(([key, value]) => [key, Number(value)])),
    charset,
    triggers,
    routines: routines.map((row) => ({ routineType: row.routineType, count: Number(row.count) })),
    events: Number(events.count),
    migrations: migrations.map((row) => ({
      name: row.name,
      checksum: row.checksum,
      finished: Boolean(row.finishedAt),
      rolledBack: Boolean(row.rolledBackAt),
      steps: Number(row.steps),
    })),
  };
  console.log(JSON.stringify(output, null, 2));
} finally {
  await connection.end();
}
