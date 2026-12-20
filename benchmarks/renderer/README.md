# Renderer benchmark

Compares math-blocks' renderer with [KaTeX](https://katex.org) and [MathJax 4](https://www.mathjax.org) (its SVG and CHTML outputs, separately) on the same expressions: how fast each one renders, in Node and in Chromium, and how much each one downloads and produces. Each run's results are saved in [`results/`](./results), so later runs can be compared against them to track progress.

## Running it

From the repo root:

```sh
pnpm install
pnpm bench:renderer
```

Chromium comes from Playwright, as for the end-to-end tests. If it isn't installed yet, run `pnpm exec playwright install chromium` first.

A full run takes about 5 minutes. It builds `dist/`, runs every measurement, writes `results/<date>-<commit>.json`, and prints a Markdown table of the main numbers. Options go after `--`:

| Option | What it does |
|---|---|
| `--only node` or `--only browser` | Runs only the Node or only the Chromium measurements. |
| `--compare results/<file>.json` | Adds the change from that run to each cell of the table, e.g. `12.0 ms (-8%)`. |
| `--out <file>` | Writes the results somewhere other than `results/`. |

For example, to see how a branch compares with the latest results on main:

```sh
pnpm bench:renderer -- --compare benchmarks/renderer/results/2026-12-19-4932d59.json
```

Sizes are exact: they're the same on every run of the same code, so any change in them is real. Times depend on the machine and on what else it's doing. On a shared cloud VM, two runs of the same code differed by 10–30%, for every library alike. So:

- Compare times from the same machine only, and treat changes under about 15% as noise.
- Prefer comparing math-blocks with the other libraries in the same run, for example its time as a multiple of KaTeX's. Every run measures all four, so that ratio cancels out how fast the machine was at the time.
- To track progress, commit a new results file when something lands that should change the numbers, and say in the PR what changed.

## What's measured

All four renderers get the same [expressions](./src/corpus.ts): 11 expressions, from `x^2+1` to the quadratic formula, nested fractions, tall delimiters, radicals with indices, two matrices, a sum, an integral, six accents and a 24-term polynomial. The 100-expression page cycles through them. math-blocks is also timed typesetting alone (`typesetMath`), without drawing.

**Node** ([`src/node/`](./src/node)):

- **Warm:** each expression, and the page, rendered to markup after 20 warm-up renders. The result is the median of 21 batches of about 5 ms each. math-blocks renders with `MathView` and `renderToStaticMarkup`, KaTeX with `renderToString`, and MathJax with `convert`.
- **Cold:** a fresh process each time, 12 times: the time to import the bundle, to set it up (math-blocks parses its font subsets), to render one expression, and then to render the page.

**Chromium** ([`src/browser/`](./src/browser)), headless, with the frame-rate limit off so times aren't rounded up to whole frames. Each time runs from the render call to the next animation frame, so it includes style, layout and paint.

- **Setup:** loading the fonts and setting the library up. The fonts are loaded here, so the renders below don't wait for them.
- **Cold:** one expression, and the page, each on a fresh page, 15 times.
- **Warm:** the page rendered 20 more times on the same page.
- **Edit:** changing `i^2` to `i^3` and back in `\sum_{i=0}^{n}i^2+\frac{n(n+1)}{2}`, 50 times. math-blocks re-renders rows that are already parsed, as its editor does. KaTeX and MathJax re-render the whole TeX string.
- **Throttled:** the cold page and the edit again with the CPU slowed down 4×, as a stand-in for a low-end phone.

To keep the comparison fair:

- math-blocks is built from the packages' source with esbuild in production mode, so the benchmark measures the working tree without `pnpm build`.
- It draws at 20px, close to KaTeX's size at a 16px body font, inside a `GlyphDefsProvider`, so glyph outlines are shared across the page.
- MathJax runs in direct mode without its loader, with the New Computer Modern font and the `base` and `ams` TeX packages. Its SVG output uses `fontCache: 'local'`, which writes each glyph's path into every SVG.
- KaTeX's and MathJax CHTML's web fonts are preloaded in setup.

**Sizes** ([`sizes.ts`](./sizes.ts)):

- **JavaScript:** each browser bundle, minified and gzipped, with math-blocks' CSS. math-blocks is also measured without React and ReactDOM, since an app that already uses React only adds math-blocks' own code.
- **Fonts and CSS:** the files each library fetches to render the 100-expression page in Chromium on a fresh page, without any preloading: math-blocks' font subsets, and KaTeX's and MathJax CHTML's web fonts and stylesheets. Each file is counted at its size as served, so fonts are compressed (WOFF or woff2) but KaTeX's CSS isn't. MathJax SVG fetches nothing, because its glyph paths are in its JavaScript.
- **Markup:** the 100-expression page rendered to a string in Node: its size, its size without the MathML that math-blocks and KaTeX add for screen readers, and its element count. MathJax SVG is also measured with `fontCache: 'global'`, which writes each glyph's path once for the page. On the server, math-blocks can't share its glyph definitions yet, so each of its SVGs has its own `<defs>`.
- **DOM:** the elements and HTML in Chromium after the page renders, where math-blocks shares its glyph definitions across the page with `GlyphDefsProvider`.

## Changing the benchmark

Changing the expressions or how something is measured makes the new results incomparable with the old ones. When you do, run the benchmark on main before and after the change, commit both results files, and say so in the PR.

## Latest results

<!-- Update this table with the output of a run when you commit a new results file. -->

[`results/2026-12-19-4932d59.json`](./results/2026-12-19-4932d59.json): main at 1377e41 plus this benchmark, Node 22.23.5 and Chromium 158 on a shared 4-vCPU Intel Xeon VM at 2.3 GHz. Times are medians.

|  | math-blocks typeset | math-blocks | KaTeX | MathJax SVG | MathJax CHTML |
|---|---|---|---|---|---|
| Node: page-100, warm | 10.4 ms | 35.5 ms | 14.3 ms | 80.9 ms | 83.3 ms |
| Node: simple, warm | 31 µs | 76 µs | 25 µs | 439 µs | 374 µs |
| Node: long (24 terms), warm | 529 µs | 991 µs | 354 µs | 2.85 ms | 2.44 ms |
| Node: import, cold | – | 26.3 ms | 12.7 ms | 38.3 ms | 37.9 ms |
| Node: setup, cold | – | 17.7 ms | 16 µs | 25.8 ms | 29.3 ms |
| Node: page-100, cold process | – | 67.0 ms | 38.0 ms | 163.2 ms | 165.1 ms |
| Chromium: setup | – | 11.6 ms | 12.6 ms | 17.4 ms | 52.7 ms |
| Chromium: 1 expression, cold, to paint | – | 21.7 ms | 18.6 ms | 13.4 ms | 16.3 ms |
| Chromium: page-100, cold, to paint | – | 152.8 ms | 112.8 ms | 162.8 ms | 209.9 ms |
| Chromium: page-100, warm, to paint | – | 86.0 ms | 80.3 ms | 95.4 ms | 105.2 ms |
| Chromium: edit, to paint | – | 1.10 ms | 1.20 ms | 1.40 ms | 1.60 ms |
| Chromium 4× throttled: page-100, cold | – | 665.8 ms | 544.5 ms | 957.3 ms | 930.1 ms |
| Chromium 4× throttled: edit | – | 5.20 ms | 7.80 ms | 11.3 ms | 9.00 ms |
| JavaScript, gzipped | – | 157.1 kB | 77.8 kB | 472.7 kB | 142.3 kB |
| JavaScript without React, gzipped | – | 111.9 kB | – | – | – |
| Fonts and CSS fetched for page-100 | – | 60.2 kB | 80.3 kB | 0.0 kB | 122.7 kB |
| Node: page-100 markup | – | 618.2 kB | 465.8 kB | 673.3 kB | 244.8 kB |
| Node: page-100 markup without MathML | – | 565.4 kB | 410.9 kB | 673.3 kB | 244.8 kB |
| Node: page-100 markup, glyph paths once per page | – | – | – | 328.6 kB | – |
| Node: page-100 elements | – | 6,970 | 12,262 | 5,508 | 5,799 |
| Chromium: page-100 DOM elements | – | 6,315 | 12,362 | 5,608 | 5,899 |
| Chromium: page-100 DOM HTML | – | 393.3 kB | 480.2 kB | 674.4 kB | 246.1 kB |

The results file also has every expression on its own, the 10th and 90th percentiles of each Chromium time, the files each library fetched, and the library versions. [`results/2026-12-19-c3a6c5b.json`](./results/2026-12-19-c3a6c5b.json) is the first run, from before sizes were measured.
