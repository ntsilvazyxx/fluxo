import { defineConfig } from 'prisma/config';
import { assertOfflinePrismaConfig } from './src/infrastructure/database/connection-policy.js';

assertOfflinePrismaConfig();

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
});
