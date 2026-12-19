// One cold run in a fresh process, started by run.ts with plain Node so that
// nothing else, such as a TypeScript loader, slows the import down.
//
//   node dist/node/cold.mjs <mb|katex|mjsvg|mjchtml> <font directory>
//
// It prints the times as JSON.
import type { CreateRenderer } from './renderer';
import { PAGE, SINGLE } from '../corpus';

const [lib, fontDir] = process.argv.slice(2);

const start = performance.now();
// A URL rather than a string literal, so that the bundler leaves the import
// to run time.
const file = new URL(
  `./${lib.startsWith('mj') ? 'mathjax' : lib}.mjs`,
  import.meta.url,
);
const { create } = (await import(file.href)) as {
  readonly create: CreateRenderer;
};
const imported = performance.now();
const renderer = await create(fontDir, lib === 'mjsvg' ? 'svg' : 'chtml');
const ready = performance.now();
renderer.render([SINGLE]);
const first = performance.now();
renderer.render(PAGE);
const page = performance.now();

console.log(
  JSON.stringify({
    import: imported - start,
    setup: ready - imported,
    first: first - ready,
    page: page - first,
  }),
);
