// Size measurements: the JavaScript each library ships, the markup it produces
// for the 100-expression page, and, from Chromium, the fonts and CSS it
// fetches and the DOM it builds. Unlike times, sizes don't vary between runs,
// so any change in them is real.
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

import { PAGE } from './src/corpus';
import type { CreateRenderer, Output } from './src/node/renderer';

export type Bytes = { readonly raw: number; readonly gzip: number };

export type Markup = {
  /** The page's markup, in UTF-16 code units, as `innerHTML.length` counts. */
  readonly bytes: number;
  /** The markup without the MathML for screen readers, where there is some. */
  readonly bytesWithoutMathml: number;
  /** The number of elements. */
  readonly elements: number;
};

export type Download = {
  /** The font and CSS files fetched, by name. */
  readonly files: readonly string[];
  /** Their total size, as served. */
  readonly bytes: number;
};

export type Dom = { readonly elements: number; readonly bytes: number };

export type Sizes = {
  // By renderer. 'mb without React' is math-blocks' code alone, for an app
  // that already ships React.
  readonly javascript?: Readonly<Record<string, Bytes>>;
  // By renderer, with 'mjsvg-global' for MathJax SVG's fontCache: 'global'.
  readonly markup?: Readonly<Record<string, Markup>>;
  readonly download?: Readonly<Record<string, Download>>;
  readonly dom?: Readonly<Record<string, Dom>>;
};

const sizeOf = (files: readonly string[]): Bytes => {
  const contents = Buffer.concat(files.map((file) => fs.readFileSync(file)));
  return {
    raw: contents.length,
    gzip: zlib.gzipSync(contents, { level: 9 }).length,
  };
};

/** The size of each browser bundle in dist/, with its CSS. */
export const measureJavaScript = (dist: string): Record<string, Bytes> => {
  const www = path.join(dist, 'www');
  return {
    mb: sizeOf([path.join(www, 'mb.js'), path.join(www, 'mb.css')]),
    'mb without React': sizeOf([
      path.join(dist, 'size/mb.js'),
      path.join(dist, 'size/mb.css'),
    ]),
    katex: sizeOf([path.join(www, 'katex.js')]),
    mjsvg: sizeOf([path.join(www, 'mjsvg.js')]),
    mjchtml: sizeOf([path.join(www, 'mjchtml.js')]),
  };
};

// The MathML that math-blocks and KaTeX add for screen readers. MathJax's
// output has none unless its accessibility extensions are loaded.
const MATHML = [
  /<span [^>]*><math [\s\S]*?<\/math><\/span>/g,
  /<span class="katex-mathml"><math[\s\S]*?<\/math><\/span>/g,
];

const measure = (markup: string): Markup => ({
  bytes: markup.length,
  bytesWithoutMathml: MATHML.reduce(
    (rest, pattern) => rest.replace(pattern, ''),
    markup,
  ).length,
  elements: (markup.match(/<[a-zA-Z]/g) ?? []).length,
});

/** The markup each renderer produces for the 100-expression page in Node. */
export const measureMarkup = async (
  importRenderer: (lib: string) => Promise<CreateRenderer>,
  fontDir: string,
): Promise<Record<string, Markup>> => {
  const renderers: readonly (readonly [string, string, Output])[] = [
    ['mb', 'mb', 'chtml'],
    ['katex', 'katex', 'chtml'],
    ['mjsvg', 'mjsvg', 'svg'],
    ['mjsvg-global', 'mjsvg', 'svg-global'],
    ['mjchtml', 'mjchtml', 'chtml'],
  ];
  const results: Record<string, Markup> = {};
  for (const [name, lib, output] of renderers) {
    const create = await importRenderer(lib);
    const renderer = await create(fontDir, output);
    results[name] = measure(renderer.render(PAGE));
  }
  return results;
};
