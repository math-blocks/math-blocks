// Runs parser-check.ts on each font file given on the command line and prints
// the results as one JSON object, keyed by path. scripts/check-font.py calls
// it; see https://github.com/math-blocks/math-blocks/issues/809.
//
// Usage: node scripts/check-font/run-parser-check.mjs font.otf [font2.otf ...]
//
// parser-check.ts is loaded through Vite with the repo's module resolution
// (vite.config.js maps @math-blocks/* to each package's src/index.ts), the
// same way Vitest loads the unit tests, so it checks the parser's current
// source without a build.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { createServer, loadConfigFromFile } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');

const fontPaths = process.argv.slice(2);
if (fontPaths.length === 0) {
  console.error('Usage: run-parser-check.mjs font.otf [font2.otf ...]');
  process.exit(2);
}

// Only the module resolution is reused: the demo's plugins don't apply here.
const { config: viteConfig } = await loadConfigFromFile(
  { command: 'serve', mode: 'development' },
  path.join(root, 'vite.config.js'),
  root,
  'silent',
);

const server = await createServer({
  root,
  configFile: false,
  resolve: viteConfig.resolve,
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});

try {
  const { checkFont } = await server.ssrLoadModule(
    path.join(here, 'parser-check.ts'),
  );
  const results = {};
  for (const fontPath of fontPaths) {
    const buffer = fs.readFileSync(fontPath);
    const data = buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength,
    );
    results[fontPath] = await checkFont(data);
  }
  process.stdout.write(JSON.stringify(results) + '\n');
} finally {
  await server.close();
}
