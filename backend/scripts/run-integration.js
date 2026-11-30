import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { IntegrationGuardError, openGuardedIntegration, validateIntegrationEnvironment, writableIntegrationDatabase } from './integration-guard.js';

import { runDatabaseCommand } from '../src/infrastructure/database/connection-policy.js';

await runDatabaseCommand('[Integração]', async () => {
  let url;
  try {
    url = validateIntegrationEnvironment(process.env);
    writableIntegrationDatabase(process.env); // The first campaign is evidence, never a reusable write target.
  } catch (error) {
    if (!(error instanceof IntegrationGuardError)) throw error;
    // These pre-connection checks use fixed messages and names from the authorized list.
    console.error(error.message);
    process.exitCode = 1;
    return;
  }
  const checked = await openGuardedIntegration();
  await checked.$disconnect();
  const targetPatterns = process.argv.slice(2).length > 0 ? process.argv.slice(2) : ['test/integration/*.test.js'];
  const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...targetPatterns], {
    stdio: 'ignore', env: { ...process.env, NODE_ENV: 'test', DATABASE_URL: url, TEST_DATABASE_URL: url, MAIL_ENABLED: '0', JWT_ACCESS_SECRET: randomBytes(48).toString('hex'), AUTH_DATA_ENCRYPTION_KEY: randomBytes(32).toString('hex') },
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
  console.info(process.exitCode === 0 ? 'Integração concluída.' : 'Integração falhou.');
});
