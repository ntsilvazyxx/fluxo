import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';

export function createScenario(id, name) {
  return { id, name, checks: [], status: 'pending' };
}

export function record(scenario, name, passed, evidence = {}) {
  assert.equal(passed, true, `${scenario.id}/${name}`);
  scenario.checks.push({ name, passed: true, ...evidence });
}

export function fail(scenario, name, evidence) {
  scenario.checks.push({ name, passed: false, ...evidence });
  scenario.status = 'reprovado';
}

export function saveScenario(directory, scenario) {
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(`${directory}/${scenario.id}.json`,
    JSON.stringify(scenario, null, 2) + '\n', { mode: 0o600 });
}
