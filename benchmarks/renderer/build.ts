// Bundles each renderer for Node and for the browser into dist/, with
// math-blocks built from the packages' source, and copies the fonts the
// browser pages load. dist/size/ has math-blocks without React, which is only
// measured, never run.
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import * as esbuild from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const dist = path.join(here, 'dist');
const www = path.join(dist, 'www');
const requireFromHere = createRequire(import.meta.url);
const requireFromRepo = createRequire(path.join(repo, 'package.json'));

// @math-blocks/* comes from the packages' source, as in the demo's Vite
// config, so the benchmark measures the working tree without a build. React
// comes from the repo root, so there's one copy of it.
const sourcePlugin: esbuild.Plugin = {
  name: 'math-blocks-source',
  setup(build) {
    build.onResolve({ filter: /^@math-blocks\/[^/]+$/ }, (args) => ({
      path: path.join(
        repo,
        'packages',
        args.path.split('/')[1],
        'src/index.ts',
      ),
    }));
    build.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, (args) => ({
      path: requireFromRepo.resolve(args.path),
    }));
  },
};

const common: esbuild.BuildOptions = {
  bundle: true,
  plugins: [sourcePlugin],
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'warning',
};

fs.rmSync(dist, { recursive: true, force: true });

await esbuild.build({
  ...common,
  entryPoints: {
    mb: 'src/node/mb.tsx',
    katex: 'src/node/katex.ts',
    mathjax: 'src/node/mathjax.ts',
    cold: 'src/node/cold.ts',
  },
  outdir: path.join(dist, 'node'),
  outExtension: { '.js': '.mjs' },
  platform: 'node',
  format: 'esm',
  loader: { '.css': 'empty', '.woff': 'empty' },
  // Some dependencies still call require().
  banner: {
    js: "import { createRequire as __createRequire } from 'module'; const require = __createRequire(import.meta.url);",
  },
});

await esbuild.build({
  ...common,
  entryPoints: {
    mb: 'src/browser/mb.tsx',
    katex: 'src/browser/katex.ts',
    mjsvg: 'src/browser/mjsvg.ts',
    mjchtml: 'src/browser/mjchtml.ts',
  },
  outdir: www,
  platform: 'browser',
  format: 'iife',
  minify: true,
  loader: { '.module.css': 'local-css', '.woff': 'file' },
});

// math-blocks again without React and ReactDOM, only to measure its size: an
// app that already uses React only adds math-blocks' own code.
await esbuild.build({
  ...common,
  plugins: [
    {
      name: 'react-external',
      setup(build) {
        build.onResolve(
          { filter: /^(react|react-dom|scheduler)(\/.*)?$/ },
          (args) => ({
            path: args.path,
            external: true,
          }),
        );
      },
    },
    sourcePlugin,
  ],
  entryPoints: { mb: 'src/browser/mb.tsx' },
  outdir: path.join(dist, 'size'),
  platform: 'browser',
  format: 'esm',
  minify: true,
  loader: { '.module.css': 'local-css', '.woff': 'file' },
});

const copy = (from: string, to: string): void =>
  fs.cpSync(from, path.join(www, to), { recursive: true });
const packageDir = (name: string): string =>
  path.dirname(requireFromHere.resolve(`${name}/package.json`));

copy(path.join(here, 'src/browser/index.html'), 'index.html');
copy(
  path.join(repo, 'packages/fonts/subsets/stix-two-math'),
  'fonts/stix-two-math',
);
copy(
  path.join(packageDir('katex'), 'dist/katex.min.css'),
  'katex/katex.min.css',
);
copy(path.join(packageDir('katex'), 'dist/fonts'), 'katex/fonts');
copy(
  path.join(packageDir('@mathjax/mathjax-newcm-font'), 'chtml/woff2'),
  'mj-woff2',
);
