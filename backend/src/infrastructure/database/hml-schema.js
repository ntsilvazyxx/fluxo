import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { hmlError, verifyHmlIdentity } from '../../config/hml.js';

const directory = new URL('../../../prisma/migrations/', import.meta.url);
const manifestUrl = new URL('../../../../.artifacts/hml-structure.sha256', import.meta.url);

export async function validateHmlSchema(client, purpose) {
  const { version } = await verifyHmlIdentity(client, purpose);
  const names = readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  if (names.length !== 14) throw hmlError('o SDD-HML-00 exige as 14 migrações previstas.');
  const [migrationTable] = await client.$queryRaw`
    SELECT TABLE_NAME AS name FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '_prisma_migrations'`;
  if (!migrationTable) throw hmlError('schema sem histórico de migrações aprovado pela S07.');
  const history = await client.$queryRaw`
    SELECT migration_name AS name, checksum, finished_at AS finished, rolled_back_at AS rolledBack
    FROM _prisma_migrations ORDER BY started_at, migration_name`;
  if (history.length !== names.length || names.some((name, index) => {
    const row = history[index];
    const checksum = createHash('sha256').update(readFileSync(new URL(`${name}/migration.sql`, directory))).digest('hex');
    return row?.name !== name || !row.finished || row.rolledBack || row.checksum !== checksum;
  })) throw hmlError('histórico, ordem ou checksums das migrações divergentes.');

  const [schema] = await client.$queryRaw`
    SELECT DEFAULT_CHARACTER_SET_NAME AS charset, DEFAULT_COLLATION_NAME AS collation
    FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = DATABASE()`;
  if (schema?.charset !== 'utf8mb4' || schema?.collation !== 'utf8mb4_unicode_ci') {
    throw hmlError('charset ou collation divergente.');
  }

  const digest = await hmlStructureDigest(client);
  let expected;
  try { expected = readFileSync(manifestUrl, 'utf8').trim(); }
  catch { throw hmlError('falta a assinatura estrutural de referência aprovada no provisionamento.'); }
  if (digest !== expected) throw hmlError('estrutura divergente da referência aprovada.');
  return { version, migrations: history.length };
}

export async function hmlStructureDigest(client) {
  const sections = [
    await client.$queryRaw`SELECT TABLE_NAME, TABLE_TYPE, ENGINE, TABLE_COLLATION FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME`,
    await client.$queryRaw`SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, EXTRA, COLLATION_NAME
      FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME, ORDINAL_POSITION`,
    await client.$queryRaw`SELECT TABLE_NAME, INDEX_NAME, COLUMN_NAME, NON_UNIQUE, INDEX_TYPE, SUB_PART
      FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX`,
    await client.$queryRaw`SELECT TABLE_NAME, CONSTRAINT_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
      FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION`,
    await client.$queryRaw`SELECT TABLE_NAME, CONSTRAINT_NAME, CONSTRAINT_TYPE FROM information_schema.TABLE_CONSTRAINTS
      WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME, CONSTRAINT_NAME`,
    await client.$queryRaw`SELECT TABLE_NAME, CONSTRAINT_NAME, CHECK_CLAUSE FROM information_schema.CHECK_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = DATABASE() ORDER BY TABLE_NAME, CONSTRAINT_NAME`,
    await client.$queryRaw`SELECT TABLE_NAME, CONSTRAINT_NAME, REFERENCED_TABLE_NAME, UPDATE_RULE, DELETE_RULE
      FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() ORDER BY TABLE_NAME, CONSTRAINT_NAME`,
  ];
  return createHash('sha256')
    .update(JSON.stringify(sections, (_key, value) => typeof value === 'bigint' ? String(value) : value)).digest('hex');
}
