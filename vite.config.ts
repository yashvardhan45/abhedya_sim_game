/// <reference types="vitest" />
import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // relative paths so dist/ works from any folder or static host
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1200, // the 3D engine, loaded only by gunner.html
    // two pages, so the 3D engine never loads with the briefing
    rollupOptions: { input: { main: 'index.html', gunner: 'gunner.html' } },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['tests/setup.ts'],
    testTimeout: 60_000,
  },
});
