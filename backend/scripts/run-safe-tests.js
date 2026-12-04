import { spawn } from 'node:child_process';

const child = spawn(process.execPath, ['--test'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    FLUXO_ENV: 'UNIT',
    DATABASE_URL: '',
    TEST_DATABASE_URL: '',
    RUN_DATABASE_INTEGRATION: '0',
    RUN_CHAT_REAL_HOMOLOGATION: '0',
    CHAT_HOMOLOGATION_DATABASE_URL: '',
  },
});

child.on('error', () => {
  console.error('Falha ao iniciar os testes seguros.');
  process.exitCode = 1;
});

child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
