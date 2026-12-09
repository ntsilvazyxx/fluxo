import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HML_DATABASE, HML_TEST_DATABASE, hmlError, verifyHmlIdentity } from '../../config/hml.js';
import { hmlStructureDigest, validateHmlSchema as validateBaseline } from './hml-schema.js';
import { appliedPrefix, isHash, loadIncrementalPlan, version as manifestVersion } from '../../../../scripts/hml-incremental-plan.mjs';
import { loadBlock02Plan } from '../../../../scripts/hml-block02-plan.mjs';
import { loadM22Plan } from '../../../../scripts/hml-migration-m22-diligences.mjs';

const artifacts = new URL('../../../../.artifacts/', import.meta.url);
const BLOCK02_VERSION = 'BLOCO02-20261204';
const M22_VERSION = 'M22-20261207';

export function resolveApprovedPlanForVersion(version) {
  const b1 = loadIncrementalPlan();
  if (version === manifestVersion) return b1;
  if (version === BLOCK02_VERSION) {
    const b2 = loadBlock02Plan();
    return {
      files: [...b1.files, ...b2.files],
      baseline: b2.baseline,
      manifestSha256: b2.manifestSha256,
    };
  }
  if (version === M22_VERSION) {
    const m22 = loadM22Plan();
    return {
      files: [
        ...m22.baselineMigrations,
        { ...m22.migration, sha256: m22.sqlSha256 },
      ],
      baseline: { migrations: m22.baselineMigrations.length },
      manifestSha256: m22.manifestSha256,
    };
  }
  return null;
}

export function readApprovedHmlStructure(database) {
  if (![HML_DATABASE, HML_TEST_DATABASE].includes(database)) throw hmlError('banco fora do catálogo estrutural.');
  const file = fileURLToPath(new URL(`hml-structure-${database}.json`, artifacts));
  let stat;
  try { stat = lstatSync(file); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  if (!stat.isFile() || realpathSync(file).toLowerCase() !== file.toLowerCase()) throw hmlError('caminho da referência estrutural inválido.');
  const record = JSON.parse(readFileSync(file, 'utf8'));
  const plan = resolveApprovedPlanForVersion(record.version);
  if (!plan || record.database !== database || record.manifestSha256 !== plan.manifestSha256 ||
    !Number.isInteger(record.migrations) || record.migrations <= plan.baseline.migrations || record.migrations > plan.files.length ||
    !isHash(record.structureSha256) || typeof record.approvalReference !== 'string' || !record.approvalReference.trim()) {
    throw hmlError('referência estrutural versionada fora do escopo aprovado.');
  }
  return record;
}

export async function validateHmlSchema(client, purpose) {
  const database = purpose === 'test' ? HML_TEST_DATABASE : HML_DATABASE;
  const reference = readApprovedHmlStructure(database);
  if (!reference) return validateBaseline(client, purpose);
  const { version } = await verifyHmlIdentity(client, purpose);
  const plan = resolveApprovedPlanForVersion(reference.version);
  const rows = await client.$queryRaw`
    SELECT migration_name, checksum, finished_at, rolled_back_at, applied_steps_count
    FROM _prisma_migrations ORDER BY started_at, migration_name`;
  if (appliedPrefix(rows, plan) !== reference.migrations) throw hmlError('histórico não corresponde à versão estrutural aprovada.');
  const [schema] = await client.$queryRaw`
    SELECT DEFAULT_CHARACTER_SET_NAME AS charset, DEFAULT_COLLATION_NAME AS collation
    FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = DATABASE()`;
  if (schema?.charset !== 'utf8mb4' || schema?.collation !== 'utf8mb4_unicode_ci' ||
    await hmlStructureDigest(client) !== reference.structureSha256) throw hmlError('estrutura divergente da referência aprovada.');
  return { version, migrations: rows.length };
}
