/// <reference types="vitest" />
import { defineConfig, type Plugin } from 'vite';

/**
 * The game is loaded by the small first script (src/boot.ts). This tells the browser about it right away in the page
 * itself, so that it is fetched side by side with that script and not only after it.
 */
const fetchGameEarly: Plugin = {
  name: 'fetch-game-early',
  transformIndexHtml: {
    order: 'post',
    handler(_html, { bundle, chunk }) {
      const files = new Set<string>();
      for (const name of chunk?.name === 'main' ? chunk.dynamicImports : []) {
        const c = bundle?.[name];
        if (c?.type !== 'chunk') continue;
        for (const f of [name, ...c.imports, ...(c.viteMetadata?.importedCss ?? [])]) files.add(f);
      }
      for (const f of [chunk?.fileName ?? '', ...(chunk?.imports ?? [])]) files.delete(f); // already in the page
      return [...files].map((f) => ({
        tag: 'link',
        attrs: f.endsWith('.css')
          ? { rel: 'preload', as: 'style', href: `./${f}`, crossorigin: true }
          : { rel: 'modulepreload', href: `./${f}`, crossorigin: true },
        injectTo: 'head' as const,
      }));
    },
  },
};

export default defineConfig({
  base: './', // relative paths so dist/ works from any folder or static host
  plugins: [fetchGameEarly],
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
