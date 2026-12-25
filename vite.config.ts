/// <reference types="vitest" />
import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // relative paths so dist/ works from any folder or static host
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1200, // the 3D engine, loaded only by gunner.html and fighter.html
    // the gun and the cockpit are pages of their own, shown in frames, so the 3D engine loads only when it is needed
    rollupOptions: { input: { main: 'index.html', gunner: 'gunner.html', fighter: 'fighter.html' } },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['tests/setup.ts'],
    testTimeout: 60_000,
  },
});
