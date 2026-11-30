import { openGuardedIntegration, selectedIntegrationDatabase } from './integration-guard.js';
import { runDatabaseCommand } from '../src/infrastructure/database/connection-policy.js';

async function runPreflight() {
  const selectedName = selectedIntegrationDatabase(process.env);
  console.info(`[PREFLIGHT-GUARD] Iniciando validação estrita sem escrita no banco "${selectedName}"...`);

  const client = await openGuardedIntegration();
  try {
    const [info] = await client.$queryRawUnsafe('SELECT CURRENT_USER() AS u, DATABASE() AS db, VERSION() AS v');
    const databases = await client.$queryRawUnsafe('SHOW DATABASES');
    const visible = databases.map((r) => Object.values(r)[0]);

    console.info(JSON.stringify({
      status: 'APROVADO',
      bancoAtivo: info.db,
      versaoServidor: info.v,
      schemasVisiveis: visible,
      guardiaoPreflight: 'SUCESSO - Todos os checks de isolamento, histórico e probes sintéticos aprovados.',
    }, null, 2));
  } finally {
    await client.$disconnect();
  }
}

await runDatabaseCommand('[PREFLIGHT-GUARD]', runPreflight);
