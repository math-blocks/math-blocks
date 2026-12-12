// Jest runs the tests whose behaviour depends on running on iOS or Android,
// in `*.native.test.tsx` files, with React Native's own Jest preset and React
// Native Testing Library. Every other test runs in Vitest with
// react-native-web; see the root vitest.config.js and this package's README.
import { createRequire } from 'module';
import path from 'path';

const require = createRequire(import.meta.url);

// The directory of a package as this package resolves it.
const packageDir = (name) =>
  path.dirname(require.resolve(`${name}/package.json`));

/** @type {import('jest').Config} */
export default {
  preset: '@react-native/jest-preset',
  rootDir: import.meta.dirname,
  testMatch: ['<rootDir>/src/**/*.native.test.{ts,tsx}'],
  // Skia's environment loads CanvasKit, which its mock draws with.
  testEnvironment: '@shopify/react-native-skia/jestEnv.js',
  setupFiles: [
    '@shopify/react-native-skia/jestSetup.js',
    // Mocks gesture-handler's native module, so that its gestures can be
    // driven with fireGestureHandler.
    'react-native-gesture-handler/jestSetup.js',
  ],
  // Babel, with React Native's preset, rather than a faster transpiler such
  // as SWC or esbuild: React Native ships its source as Flow, which only
  // Babel can strip, and the preset runs React Native's own plugins, such as
  // the codegen for native components. Our TypeScript could use SWC, but
  // that saved under a second on a run without Jest's cache, not enough for
  // a second transformer whose settings would have to match this one's.
  transform: {
    '^.+\\.(js|jsx|ts|tsx|mjs)$': [
      'babel-jest',
      { presets: ['module:@react-native/babel-preset'] },
    ],
  },
  // React Native, Skia and the other React Native packages ship code that
  // Node can't run as it is, such as Flow types and ES modules. pnpm keeps
  // packages under node_modules/.pnpm, so both layouts are matched.
  transformIgnorePatterns: [
    'node_modules/(?!(\\.pnpm/[^/]+/node_modules/)?(react-native|@react-native|@shopify/react-native-skia|react-native-gesture-handler|canvaskit-wasm)(/|$))',
  ],
  // With --coverage, in CI, Codecov picks up coverage/lcov.info and merges it
  // with Vitest's. Its paths are from the repository's root, like Vitest's,
  // so that src/math-editor.tsx isn't mistaken for @math-blocks/react's. It
  // uses V8's coverage, like Vitest, which counts every line of a statement
  // rather than the line it starts on. Codecov merges the reports line by
  // line, so with Babel's coverage the other lines would stay uncovered.
  coverageProvider: 'v8',
  // Only this package's files that the tests load: V8 counts every line of a
  // file, comments too, so a file Jest doesn't load, or another package's,
  // would add lines that Vitest's report doesn't count as missed.
  coveragePathIgnorePatterns: [
    '/node_modules/',
    '/__tests__/',
    '^(?!.*/packages/react-native/src/)',
  ],
  coverageReporters: [
    'text-summary',
    ['lcov', { projectRoot: path.join(import.meta.dirname, '../..') }],
  ],
  moduleNameMapper: {
    // Reanimated needs native modules, or a DOM, that Jest doesn't have.
    '^react-native-reanimated$': '<rootDir>/src/__tests__/reanimated-mock.tsx',
    // Measures the editor on the JavaScript thread instead of Reanimated's
    // UI thread; see that file.
    '^\\./live-overlay-boxes$': '<rootDir>/src/__tests__/live-overlay-boxes.ts',
    // The other @math-blocks packages are tested from their source, as in
    // Vitest, so that their dist doesn't need building first.
    '^@math-blocks/([^/]+)$': '<rootDir>/../$1/src',
    // react-common and the other packages, loaded from source, would get
    // React 18 from their own node_modules. Two copies of React can't share
    // hooks or context, so every import of React gets this package's React 19.
    '^react$': packageDir('react'),
    '^react/(.*)$': `${packageDir('react')}/$1`,
  },
};
