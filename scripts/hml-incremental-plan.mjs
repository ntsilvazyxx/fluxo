import { readFileSync, readdirSync } from 'node:fs';
import { hash, MigrationError, readPlan, statementsFor, verifyHistory } from './hml-migration-policy.mjs';

export const version = 'B-1.1.0';
export const baselineUrl = new URL('hml-migration-manifest.json', import.meta.url);
export const manifestUrl = new URL('hml-migration-manifest-B-1.1.0.json', import.meta.url);
export const isHash = (value) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
export function check(condition, code) {
  if (!condition) throw new MigrationError(code);
}

export function loadIncrementalPlan() {
  const bytes = readFileSync(manifestUrl);
  const { version: manifestVersion, baseline, incremental } = JSON.parse(bytes);
  const base = readFileSync(baselineUrl);
  check(manifestVersion === version && hash(base) === baseline.manifestSha256 && isHash(baseline.structureSha256), 'MANIFESTO');
  const initial = readPlan(JSON.parse(base), new URL('../backend/prisma/migrations/', import.meta.url));
  check(initial.length === baseline.migrations &&
    initial.reduce((sum, file) => sum + file.statements.length, 0) === baseline.instructions, 'BASE');

  const directory = new URL('../backend/prisma/hml-pending/', import.meta.url);
  const names = readdirSync(directory, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  check(incremental.length > 0 && incremental.length === names.length, 'ORDEM');
  let previous = initial.at(-1).name;
  const tail = incremental.map(({ name, sha256, instructions, referenceTables }, index) => {
    check(/^\d{14}_[a-z0-9_]+$/.test(name) && name === names[index] && name > previous && isHash(sha256), 'ORDEM');
    previous = name;
    const sql = readFileSync(new URL(`${name}/migration.sql`, directory));
    check(hash(sql) === sha256, 'HASH');
    const statements = statementsFor(sql.toString('utf8'));
    check(statements.length === instructions, 'INSTRUCOES');
    const createTables = statements.map((statement) => /^CREATE TABLE `([a-z0-9_]+)`\s*\(/i.exec(statement)?.[1]);
    check(createTables.every(Boolean) && new Set(createTables).size === createTables.length, 'DDL_INCREMENTAL');
    const references = [...new Set(statements.flatMap((statement) =>
      [...statement.matchAll(/\bFOREIGN KEY\s*\([^)]*\)\s*REFERENCES\s+`([a-z0-9_]+)`\s*\(/gi)].map((match) => match[1])))].sort();
    check(JSON.stringify(references) === JSON.stringify(referenceTables), 'REFERENCIAS');
    return { name, sha256, statements, referenceTables, createTables };
  });
  return { files: [...initial, ...tail], baseline, manifestSha256: hash(bytes) };
}

export function appliedPrefix(rows, plan) {
  check(rows.length >= plan.baseline.migrations && rows.length <= plan.files.length, 'HISTORICO');
  verifyHistory(rows, plan.files.slice(0, rows.length), true);
  return rows.length;
}
