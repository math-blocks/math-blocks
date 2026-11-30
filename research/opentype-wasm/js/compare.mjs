// Checks the port-slice wasm against @math-blocks/opentype's JS parser on a
// real CFF font, then times parse + outline for JS, the port and ttf-parser.
// Usage: node compare.mjs <font.otf> <port.wasm> <ttfp.wasm>
import fs from 'node:fs';
import { parse } from '../../../packages/opentype/dist/index.js';
import { instantiate, WasmFont } from './raw-wrapper.mjs';

const [fontPath, portWasm, ttfpWasm] = process.argv.slice(2);
const bytes = fs.readFileSync(fontPath);
const ab = () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);

const jsFont = await parse(ab());
const port = await instantiate(fs.readFileSync(portWasm));
const ttfp = await instantiate(fs.readFileSync(ttfpWasm));
const pf = new WasmFont(port, ab());
const tf = new WasmFont(ttfp, ab());
const nGlyphs = port.font_num_glyphs(pf.h);

// 1. Correctness: compare every glyph's path with the JS parser.
const close = (a, b) => Math.abs(a - b) < 0.01;
let bad = 0, checked = 0;
for (let g = 0; g < nGlyphs; g++) {
  const a = jsFont.getGlyph(g).path;
  const b = pf.path(g);
  checked++;
  const same = a.length === b.length && a.every((c, i) => c.type === b[i].type && ['x', 'y', 'x1', 'y1', 'x2', 'y2'].every((k) => c[k] === undefined || close(c[k], b[i][k])));
  if (!same && bad++ < 3) console.log('mismatch gid', g, JSON.stringify(a).slice(0, 200), JSON.stringify(b).slice(0, 200));
}
let cmapBad = 0;
for (const ch of 'abcxyz0123+=−∑∫√αβγ𝑥𝑦') {
  if (jsFont.getGlyphID(ch) !== pf.glyphIndex(ch.codePointAt(0))) cmapBad++;
}
console.log(`paths: ${checked - bad}/${checked} glyphs match JS; cmap mismatches: ${cmapBad}`);

// 2. Speed. Parse = bytes -> font object. Outline = every glyph's path,
// as Command objects (what consumers use today).
const time = async (label, n, fn) => {
  await fn();
  const t0 = performance.now();
  for (let i = 0; i < n; i++) await fn();
  const ms = (performance.now() - t0) / n;
  console.log(`${label.padEnd(44)} ${ms.toFixed(2)} ms`);
};
const N = 20;
await time('JS parse (incl. MATH, eager tables)', N, () => parse(ab()));
await time('port parse (copy into wasm + parse)', N, () => new WasmFont(port, ab()));
await time('ttf-parser parse (copy into wasm + parse)', N, () => new WasmFont(ttfp, ab()));
await time(`JS outline all ${nGlyphs} glyphs (fresh font, no cache)`, 5, async () => {
  const f = await parse(ab());
  for (let g = 0; g < nGlyphs; g++) f.getGlyph(g);
});
await time(`port outline all glyphs -> Command[]`, 5, () => { for (let g = 0; g < nGlyphs; g++) pf.path(g); });
await time(`ttf-parser outline all glyphs -> Command[]`, 5, () => { for (let g = 0; g < nGlyphs; g++) tf.path(g); });
await time(`port outline all glyphs -> SVG string`, 5, () => { for (let g = 0; g < nGlyphs; g++) pf.svg(g); });
console.log('wasm memory after tests (port / ttfp):', port.memory.buffer.byteLength >> 10, 'KiB /', ttfp.memory.buffer.byteLength >> 10, 'KiB');
