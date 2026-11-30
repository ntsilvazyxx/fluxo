import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { getChatHomologationDatabaseUrl } from '../testing/chat-homologation-guard.js';
import { reportDatabaseFailure } from '../src/infrastructure/database/connection-policy.js';

const rootEnv = path.resolve(import.meta.dirname, '../../.env.homologation.local');
const localEnv = path.resolve(import.meta.dirname, '../.env.homologation.local');
if (existsSync(rootEnv)) {
  dotenv.config({ path: rootEnv });
} else if (existsSync(localEnv)) {
  dotenv.config({ path: localEnv });
}

try {
  getChatHomologationDatabaseUrl();
} catch (error) {
  reportDatabaseFailure('[Homologação real]', error);
  process.exit(1);
}

const child = spawn(process.execPath, [
  '--test',
  '--test-concurrency=1',
  'test/chat/chat-real-homologation.test.js',
  'test/chat/chat-staging-real-homologation.test.js',
], {
  stdio: 'ignore',
  env: process.env,
});

child.on('error', () => {
  console.error('Falha ao iniciar a homologação real do Chat.');
  process.exitCode = 1;
});

child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
  console.info(process.exitCode === 0 ? 'Homologação do Chat concluída.' : 'Homologação do Chat falhou.');
});
