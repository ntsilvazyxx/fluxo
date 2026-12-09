import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { IntegrationGuardError, ISOLATED_TEST_V21_DATABASE, ISOLATED_TEST_V22_DATABASE, openGuardedIntegration, validateIntegrationEnvironment, writableIntegrationDatabase } from './integration-guard.js';
import { HML_TEST_DATABASE, HmlGuardError, validateHmlApplication } from '../src/config/hml.js';
import { runDatabaseCommand } from '../src/infrastructure/database/connection-policy.js';

await runDatabaseCommand('[Integração]', async () => {
  let url;
  try {
    if (process.env.INTEGRATION_DATABASE_NAME === HML_TEST_DATABASE) {
      validateHmlApplication();
      process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
      process.env.NODE_ENV = 'test';
    } else if ([ISOLATED_TEST_V21_DATABASE, ISOLATED_TEST_V22_DATABASE].includes(process.env.INTEGRATION_DATABASE_NAME)) {
      process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
      process.env.NODE_ENV = 'test';
    }
    url = validateIntegrationEnvironment(process.env);
    writableIntegrationDatabase(process.env); // The first campaign is evidence, never a reusable write target.
    const checked = await openGuardedIntegration();
    await checked.$disconnect();
  } catch (error) {
    if (!(error instanceof IntegrationGuardError || error instanceof HmlGuardError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
    return;
  }
  const targetPatterns = process.argv.slice(2).length > 0 ? process.argv.slice(2) : ['test/integration/*.test.js'];
  const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...targetPatterns], {
    stdio: 'ignore', env: { ...process.env, NODE_ENV: 'test', DATABASE_URL: url, TEST_DATABASE_URL: url, MAIL_ENABLED: '0', JWT_ACCESS_SECRET: randomBytes(48).toString('hex'), AUTH_DATA_ENCRYPTION_KEY: randomBytes(32).toString('hex') },
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
  console.info(process.exitCode === 0 ? 'Integração concluída.' : 'Integração falhou.');
});
