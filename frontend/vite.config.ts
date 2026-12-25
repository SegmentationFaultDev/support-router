import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const BASE_PATH = '/support-router/';

export default defineConfig({
  base: BASE_PATH,
  plugins: [react()],
  build: {
    outDir: '../src/support_router/web/app',
    emptyOutDir: true,
    license: { fileName: 'assets/licenses.md' },
  },
  server: {
    proxy: {
      [`${BASE_PATH}predict`]: 'http://127.0.0.1:8001',
      [`${BASE_PATH}health`]: 'http://127.0.0.1:8001',
    },
  },
  test: {
    environment: 'jsdom',
    env: { BASE_URL: BASE_PATH },
    setupFiles: './src/test-setup.ts',
    clearMocks: true,
    restoreMocks: true,
  },
});
