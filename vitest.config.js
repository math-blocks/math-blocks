import { defineConfig } from 'vitest/config';

import viteConfig from './vite.config.js';

// Only reuse the demo's module resolution (the @math-blocks/* alias that points
// each package at its src/index.ts). Its plugins and build settings are for the
// demo and don't apply to the unit tests.
export default defineConfig({
  resolve: {
    alias: [
      ...viteConfig.resolve.alias,
      // packages/react-native's tests run React Native's web implementation,
      // and so does React Native Skia's headless mode.
      { find: /^react-native$/, replacement: 'react-native-web' },
    ],
  },
  test: {
    globals: true,
    // Tests that need a DOM opt in with a `@vitest-environment jsdom` docblock.
    environment: 'node',
    include: ['{packages,demo}/**/*.test.{ts,tsx,js,jsx}'],
    // Playwright runs the end-to-end tests in e2e/; see playwright.config.ts.
    exclude: ['**/node_modules/**', '**/out/**', '**/dist/**', 'e2e/**'],
    setupFiles: ['./vitest.setup.js'],
    server: {
      deps: {
        // Transform React Native Skia instead of loading it with Node's
        // require(), so that its imports of react-native get the alias above.
        inline: [/@shopify\/react-native-skia/],
      },
    },
    coverage: {
      provider: 'v8',
      // Codecov picks up coverage/lcov.info in CI.
      reporter: ['text', 'lcov', 'clover', 'json'],
      include: ['packages/**/*.{ts,tsx}'],
      exclude: [
        '**/node_modules/**',
        '**/out/**',
        '**/dist/**',
        '**/__tests__/**',
        '**/*.d.ts',
        '**/test-util.ts',
        // Test-only helpers for parsing and printing plain-text math.
        'packages/grader/src/testing/**',
        // Random expressions for the solver's property tests.
        'packages/solver/src/testing/**',
        // A script, run by hand, that generates semantic's types.ts and
        // builders.ts. Its `istanbul ignore` comment kept it out of Jest's
        // coverage, but V8 coverage doesn't read that comment.
        'packages/semantic/src/codegen.ts',
        // A script, run by hand, that writes @math-blocks/fonts/native. A
        // unit test checks that its output is up to date.
        'packages/fonts/scripts/**',
      ],
    },
  },
});
