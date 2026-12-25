import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: '../src/support_router/web/app',
    emptyOutDir: true,
    license: { fileName: 'assets/licenses.md' },
  },
  server: {
    proxy: {
      '/predict': 'http://127.0.0.1:8001',
      '/health': 'http://127.0.0.1:8001',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
    clearMocks: true,
    restoreMocks: true,
  },
});
