import { createRequire } from 'module';
import path from 'path';
import { defineConfig } from 'vitest/config';

import viteConfig from './vite.config.js';

const REACT_NATIVE_TESTS = 'packages/react-native/**/*.test.{ts,tsx}';
// packages/react-native's tests of behaviour only iOS and Android have, which
// Jest runs with React Native's preset (see its jest.config.js).
const REACT_NATIVE_JEST_TESTS =
  'packages/react-native/**/*.native.test.{ts,tsx}';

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
    // Playwright runs the end-to-end tests in e2e/; see playwright.config.ts.
    exclude: ['**/node_modules/**', '**/out/**', '**/dist/**', 'e2e/**'],
    setupFiles: ['./vitest.setup.js'],
    // Each project's `include` is its own: a project that extends this config
    // adds its patterns to any set here, rather than replacing them.
    projects: [
      {
        extends: true,
        test: {
          name: 'default',
          include: ['{packages,demo}/**/*.test.{ts,tsx,js,jsx}'],
          exclude: [REACT_NATIVE_TESTS],
        },
      },
      {
        // packages/react-native uses React 19 and the rest of the repository
        // uses React 18. The packages it imports, such as react-common, are
        // loaded from their source, where `react` would be React 18, the
        // version in their own node_modules. Two copies of React can't share
        // hooks or context, so in its tests every import of React from source
        // gets the package's own React 19.
        extends: true,
        // React Native's bundlers define __DEV__, and gesture-handler's web
        // build reads it.
        define: { __DEV__: true },
        resolve: {
          // Skia's web build, as Metro and webpack pick it for the web, so
          // that it draws with CanvasKit rather than looking for its native
          // module.
          extensions: [
            '.web.js',
            '.web.ts',
            '.web.tsx',
            '.mjs',
            '.js',
            '.mts',
            '.ts',
            '.jsx',
            '.tsx',
            '.json',
          ],
          alias: [
            {
              find: /^react(\/.*)?$/,
              replacement: `${path.dirname(
                createRequire(
                  path.join(import.meta.dirname, 'packages/react-native/'),
                ).resolve('react/package.json'),
              )}$1`,
            },
          ],
        },
        test: {
          name: 'react-native',
          include: [REACT_NATIVE_TESTS],
          exclude: [REACT_NATIVE_JEST_TESTS],
        },
      },
    ],
    server: {
      deps: {
        // Transform React Native Skia instead of loading it with Node's
        // require(), so that its imports of react-native get the alias above.
        // Reanimated and worklets too, whose ES modules import files without
        // their extensions, and pick web builds by them, which Node can't do.
        inline: [
          /@shopify\/react-native-skia/,
          /react-native-reanimated/,
          /react-native-worklets/,
        ],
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
