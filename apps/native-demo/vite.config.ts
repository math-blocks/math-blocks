import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const root = path.resolve(__dirname, '../..');

// react-native-web stands in for react-native, and Skia draws with CanvasKit
// (WebAssembly) instead of its native module. Files ending in .web.js win
// over plain .js ones, as with Metro's web platform.
const extensions = [
  '.web.tsx',
  '.web.ts',
  '.web.jsx',
  '.web.js',
  '.tsx',
  '.ts',
  '.jsx',
  '.js',
  '.mjs',
  '.json',
];

export default defineConfig({
  plugins: [react()],
  define: {
    // Skia's web build stores CanvasKit on `global`, as React Native does.
    global: 'globalThis',
    __DEV__: JSON.stringify(process.env.NODE_ENV !== 'production'),
  },
  resolve: {
    extensions,
    alias: [
      { find: /^react-native$/, replacement: 'react-native-web' },
      // Like the root demo, use each package's source, so that changes to the
      // typesetter show up without a build.
      {
        find: /^@math-blocks\/([a-z-]+)$/,
        replacement: path.join(root, 'packages/$1/src/index.ts'),
      },
    ],
  },
  optimizeDeps: {
    esbuildOptions: {
      resolveExtensions: extensions,
      define: { global: 'globalThis' },
    },
  },
  build: {
    // Keep the font subsets as separate files rather than data URLs.
    assetsInlineLimit: (filePath) =>
      /\.(otf|woff|wasm)$/.test(filePath) ? false : undefined,
  },
  server: {
    fs: { allow: [root] },
  },
});
