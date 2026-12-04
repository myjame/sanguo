import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: { assetsInlineLimit: Number.MAX_SAFE_INTEGER },
  test: {
    environment: 'jsdom',
    clearMocks: false,
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    coverage: { reporter: ['text', 'html'], include: ['src/engine/**/*.ts'] },
  },
});
