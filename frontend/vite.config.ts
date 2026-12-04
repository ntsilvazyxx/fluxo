import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

const envDir = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig(({ mode }) => {
  const { SEAF_LOCAL_API_PORT: localApiPort, VITE_FLUXO_ENV: deployment } = loadEnv(mode, envDir, ['SEAF_LOCAL_API_PORT', 'VITE_FLUXO_ENV']);
  const hml = deployment === 'HML';

  return {
    envDir,
    plugins: [react(), tailwindcss()],
    resolve: {
      dedupe: ['react', 'react-dom'],
    },
    optimizeDeps: {
      include: ['react', 'react-dom', '@dnd-kit/core', '@dnd-kit/sortable', '@dnd-kit/utilities'],
    },
    server: {
      port: hml ? 5174 : 5173,
      ...(hml && { host: '127.0.0.1', strictPort: true }),
      ...(localApiPort && {
        proxy: {
          '/api/v1': { target: `http://127.0.0.1:${localApiPort}` },
        },
      }),
    },
    test: {
      environment: 'jsdom',
      setupFiles: './src/test/setup.ts',
    },
  };
});
