import { blockPrismaMigrate, runDatabaseCommand } from '../src/infrastructure/database/connection-policy.js';

// Block before loading configuration, checking the database or launching the Prisma schema engine.
await runDatabaseCommand('[DEPLOY-MIGRATE]', blockPrismaMigrate);
