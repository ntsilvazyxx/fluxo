import { readFileSync, readdirSync } from 'node:fs';
import { hash, MigrationError, statementsFor } from './hml-migration-policy.mjs';

const manifestUrl = new URL('./hml-migration-manifest-BLOCO02-executor.json', import.meta.url);
const candidateDir = new URL('../backend/prisma/hml-candidates/', import.meta.url);
const check = (condition, code) => {
  if (!condition) throw new MigrationError(code);
};

export function loadBlock02Plan() {
  const bytes = readFileSync(manifestUrl);
  const manifest = JSON.parse(bytes);
  check(manifest.version === 'BLOCO02-20261204', 'MANIFESTO');
  check(manifest.baseline.migrations === 15, 'BASE');
  const names = readdirSync(candidateDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  const incrementalNames = manifest.incremental.map((entry) => entry.name);
  check(JSON.stringify(incrementalNames) === JSON.stringify(names.filter((name) => /^202612041/.test(name))), 'ORDEM');
  let previous = '';
  const files = manifest.incremental.map((entry) => {
    check(entry.name > previous && /^[0-9a-f]{64}$/.test(entry.sha256), 'ORDEM');
    previous = entry.name;
    const sql = readFileSync(new URL(`${entry.name}/migration.sql`, candidateDir));
    check(hash(sql) === entry.sha256, 'HASH');
    const statements = statementsFor(sql.toString('utf8'));
    check(statements.length === entry.instructions, 'INSTRUCOES');
    const createTables = statements.map((statement) =>
      /^CREATE TABLE `([a-z0-9_]+)`\s*\(/i.exec(statement)?.[1]);
    check(createTables.every(Boolean) && createTables.length === entry.createTables.length &&
      JSON.stringify(createTables) === JSON.stringify(entry.createTables), 'DDL_INCREMENTAL');
    const references = [...new Set(statements.flatMap((statement) =>
      [...statement.matchAll(/\bREFERENCES\s+`([a-z0-9_]+)`\s*\(/gi)].map((match) => match[1])))].sort();
    check(JSON.stringify(references) === JSON.stringify([...entry.referenceTables].sort()), 'REFERENCIAS');
    return { ...entry, statements };
  });
  return { manifestSha256: hash(bytes), baseline: manifest.baseline, files };
}
