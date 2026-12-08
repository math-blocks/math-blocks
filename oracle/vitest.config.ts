import { defineConfig } from 'vitest/config';

import viteConfig from '../vite.config.js';

// The SymPy comparison in this folder.  It needs Python with SymPy, so it
// isn't part of `pnpm test`; run it with `pnpm test:oracle`.
export default defineConfig({
  resolve: viteConfig.resolve,
  test: {
    globals: true,
    environment: 'node',
    include: ['oracle/**/*.test.ts'],
  },
});
