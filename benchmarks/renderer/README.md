# Renderer benchmark

Times math-blocks' renderer against [KaTeX](https://katex.org) and [MathJax 4](https://www.mathjax.org) (its SVG and CHTML outputs, separately) on the same expressions, in Node and in Chromium. Each run's results are saved in [`results/`](./results), so later runs can be compared against them to track progress.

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
pnpm bench:renderer -- --compare benchmarks/renderer/results/2026-12-19-c3a6c5b.json
```

Times depend on the machine and on what else it's doing. On a shared cloud VM, two runs of the same code differed by 10–30%, for every library alike. So:

- Compare runs from the same machine only, and treat changes under about 15% as noise.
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

## Changing the benchmark

Changing the expressions or how something is measured makes the new results incomparable with the old ones. When you do, run the benchmark on main before and after the change, commit both results files, and say so in the PR.

## Latest results

<!-- Update this table with the output of a run when you commit a new results file. -->

[`results/2026-12-19-c3a6c5b.json`](./results/2026-12-19-c3a6c5b.json): main at 1377e41 plus this benchmark, Node 22.23.5 and Chromium 158 on a shared 4-vCPU Intel Xeon VM at 2.3 GHz. Medians:

|  | math-blocks typeset | math-blocks | KaTeX | MathJax SVG | MathJax CHTML |
|---|---|---|---|---|---|
| Node: page-100, warm | 11.6 ms | 32.2 ms | 12.9 ms | 83.4 ms | 84.6 ms |
| Node: simple, warm | 42 µs | 79 µs | 29 µs | 587 µs | 492 µs |
| Node: long (24 terms), warm | 506 µs | 1.00 ms | 320 µs | 2.52 ms | 2.88 ms |
| Node: import, cold | – | 27.4 ms | 12.0 ms | 38.0 ms | 38.7 ms |
| Node: setup, cold | – | 19.2 ms | 15 µs | 25.4 ms | 29.5 ms |
| Node: page-100, cold process | – | 67.9 ms | 36.9 ms | 162.0 ms | 167.3 ms |
| Chromium: setup | – | 11.3 ms | 10.8 ms | 18.2 ms | 52.3 ms |
| Chromium: 1 expression, cold, to paint | – | 20.3 ms | 9.90 ms | 14.1 ms | 16.2 ms |
| Chromium: page-100, cold, to paint | – | 142.3 ms | 121.4 ms | 168.0 ms | 174.1 ms |
| Chromium: page-100, warm, to paint | – | 81.7 ms | 80.9 ms | 95.9 ms | 118.1 ms |
| Chromium: edit, to paint | – | 900 µs | 1.20 ms | 1.40 ms | 1.50 ms |
| Chromium 4× throttled: page-100, cold | – | 658.9 ms | 541.2 ms | 940.8 ms | 901.4 ms |
| Chromium 4× throttled: edit | – | 4.70 ms | 6.70 ms | 12.5 ms | 9.30 ms |

The results file also has every expression on its own, the 10th and 90th percentiles of each Chromium time, and the library versions.
