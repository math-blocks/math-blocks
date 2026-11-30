# Could `@math-blocks/opentype` ship as a smaller `no_std` Rust `.wasm`?

**Answer: no.** A careful hand port would be about 10% smaller uncompressed. Over the wire it would be roughly 20–40% larger with gzip or brotli, glue included. A port built on `ttf-parser` would be about 3× larger. Wasm is only smaller if you count uncompressed bytes, and bundles aren't served that way. The port is 4× faster at outlining glyphs, but in absolute terms that saves under a millisecond per render, so it isn't a reason to switch either.

**Recommendation:** keep the TypeScript. If bundle size matters, see the last section for cheaper ways to get it down.

All numbers are bytes. "gz" is `gzip -9` and "br" is brotli quality 11. JavaScript is minified with esbuild. Wasm is built `no_std` + `alloc` with `opt-level="z"`, `lto`, `codegen-units=1`, `panic="abort"` and `strip`, then run through `wasm-opt -Oz` (binaryen 123). The toolchain is rustc 1.97.0. Raw data is in `opentype-wasm/results/`.

## Size table

### Baseline: today's JavaScript

| What | raw | gz | br |
|---|---:|---:|---:|
| `dist/index.js`, unminified, on `main` | 84,302 | 21,679 | 18,567 |
| `dist/index.js`, minified | 41,027 | 14,594 | 12,698 |
| Consumer: `parse` + `getFontData` (tree-shaken) | 36,960 | 13,291 | 11,525 |
| Consumer: demo app (`loadFontSubsets`, `fromBaseUrl`, `getFontData`, `parse`) | 40,198 | 14,418 | 12,516 |
| Consumer: `@math-blocks/typesetter`'s value imports (`glyphGroupsForText`, `GlyphNotFoundError`) | 4,291 | 1,965 | 1,604 |
| Whole package with #1046 (GSUB) and #1047 (GDEF/MATH variations) | 46,205 | 16,487 | 14,399 |
| **Full scope**: the above plus `fvar`/`avar`/`gvar`/glyph variations wired in¹ | **54,127** | **19,125** | **16,747** |
| Full scope, only the part a port would replace² | 46,087 | 15,931 | 14,023 |
| Full scope, the part that stays in JS either way³ | 8,433 | 3,710 | 3,152 |
| JS equivalent of the hand-port slice (directory, `head`, `hhea`, `hmtx`, `cmap`, CFF) | 18,610 | 6,558 | 5,709 |

¹ The variable-font modules (`variations.ts`, `glyph-variations.ts`, `fvar`, `avar`, `gvar`) aren't reachable from `index.ts` on `main` yet, so today they ship 0 bytes. I added them to show the full scope.
² `parse`, plus everything it reaches, GSUB, MATH variations and the variable-font modules.
³ `loader`, `glyph-groups` (including 3.8 KB of JSON), `combined-font`, `errors` and `util`. These handle `fetch`, the glyph-group data and combining parsed fonts, so they'd stay in JS even with a wasm core.

### Wasm: measured

| Variant | wasm raw | gz | br | JS glue (br) |
|---|---:|---:|---:|---:|
| `ttf-parser` proxy, base (CFF, `glyf`, `cmap`, `hmtx`, MATH), dlmalloc | 65,892 | 37,574 | 33,305 | ~570 |
| … same, talc | 62,935 | 36,350 | 32,221 | ~570 |
| … same, bump allocator | 60,937 | 35,240 | 31,333 | ~570 |
| … + GSUB | 69,993 | 39,381 | 34,698 | ~570 |
| … + variable fonts (`fvar`, `avar`, `gvar`, HVAR, …) | 90,841 | 48,670 | 42,471 | ~570 |
| … full (GSUB + variable fonts), talc | 91,872 | 49,136 | 42,879 | ~570 |
| **Hand-port slice**, dlmalloc | 19,499 | 9,827 | 8,572 | 568 |
| **Hand-port slice**, talc | 16,737 | 8,729 | 7,614 | 568 |
| **Hand-port slice**, bump allocator | 14,544 | 7,635 | 6,603 | 568 |
| Hand-port slice, bump, using core's `str::parse::<f64>` for CFF reals | 32,448 | 22,810 | 20,577 | 568 |
| Hand-port slice, talc, **wasm-bindgen** `--target web` | 20,806 | 10,646 | 9,301 | 1,458 |
| Hand-port slice, talc, wasm-bindgen `--target bundler` | 20,806 | 10,646 | 9,301 | 941 (two files) |

The hand port's slice has the same scope as the JS slice row in the baseline table. Against that row, wasm is **0.78× raw but 1.16× gzip and 1.16× brotli**, even with a bump allocator and the hand-written glue left out. talc adds about 1.0 KB brotli on top of bump, and dlmalloc about 2.0 KB.

### Projection for a full port

To project a full port, I scaled the 14.0 KB brotli of JS that would move by the slice's measured ratio, then added the allocator, the glue and the JS that stays:

| Full scope, consumer total | raw | gz | br |
|---|---:|---:|---:|
| JS (today's code, everything wired in) | 54.1 K | 19.1 K | **16.7 K** |
| Hand port, raw ABI, talc: wasm ≈ 38 K / 19.6 K / 17.2 K, plus glue ≈ 4 K / 1.8 K / 1.5 K, plus JS that stays | ≈ 50 K | ≈ 25 K | **≈ 22 K (+30%)** |
| Same, bump allocator | ≈ 48 K | ≈ 24 K | ≈ 21 K (+25%) |
| Same, wasm-bindgen instead of the raw ABI | ≈ 55 K | ≈ 28 K | ≈ 25 K (+50%) |
| Port on top of `ttf-parser` (full, talc) | ≈ 104 K | ≈ 55 K | ≈ 48 K (+185%) |

The glue estimate covers turning the 56 MATH constants, glyph info, variants, kern records, `head`/`hhea` and the CFF `TopDict` back into the objects `Font` exposes today. The field-name strings move from the JS into the glue, so they cost about the same on both sides.

## Why wasm loses here

- **Wasm compresses worse than minified JS.** Minified JS full of repeated identifiers and DataView calls gzips about 2.9:1. Wasm machine code at `-Oz` gzips about 1.9:1. The raw-size advantage disappears once the bytes are compressed.
- **JS gets things for free from the platform.** `parseFloat` is free in JS. In Rust, core's float parser (dec2flt plus its power-of-five tables) is **about 14 KB brotli**, which is 2× the whole slice. ttf-parser pays that cost: it is `<f64 as FromStr>::from_str` plus most of the 12.9 KB `.rodata` in `results/twiggy-ttfp-base-bump.txt`. The hand port avoids it by building the number from its digits. Likewise, `DecompressionStream` (WOFF), `TextDecoder` and `fetch` would have to stay in JS.
- **The allocator and Rust's runtime cost a fixed amount.** talc is about 1.5 KB of code, and `RawVec::grow` and friends add about 1 KB more.
- **ttf-parser does far more than we need.** It includes CFF2, `cmap` formats 0/2/6/10/14, OS/2, `post`, `vmtx`, `VORG`, HVAR/MVAR, `kern` and more. `Face::parse_tables` alone is 17.7 KB (`results/twiggy-ttfp-full-talc.txt`). It's a good correctness reference but a poor size proxy for our feature set.

## The hand port

`opentype-wasm/port-slice` covers the sfnt directory, `cmap` formats 4/12/13, `hhea`/`hmtx`, CFF INDEXes, the top and private DICTs, charset and glyph names (all 391 standard strings), and the full Type 2 charstring interpreter: subroutines, hint masks, flex, hflex, flex1 and hflex1. It's about 920 lines of Rust, plus 70 for the wasm-bindgen variant.

I checked it against `dist/index.js` on every glyph of three CFF fonts. All outlines and all `cmap` spot checks match:

| Font | Glyph outlines matching JS |
|---|---|
| STIX2Math | 5,543 / 5,543 |
| Latin Modern Math | 4,802 / 4,802 |
| TeX Gyre Pagella Math | 4,246 / 4,246 |

The first run turned up a width-parity bug in the port, which is now fixed (`results/compare.txt`).

## Glue: raw `extern "C"` vs wasm-bindgen

- **Raw exports plus a hand-written wrapper** (`js/raw-wrapper.mjs`): 1.4 KB minified, 0.57 KB brotli. It needs no generated code and no init step beyond `WebAssembly.instantiate`.
- **wasm-bindgen** costs more on both sides:
  - The `.wasm` grows by about 4 KB raw, 1.7 KB brotli, for externref tables, string and Vec marshalling and `__wbindgen_*` helpers.
  - The generated JS is 4.1 KB minified, 1.5 KB brotli, for `--target web`.
  - It still returns a `Float32Array`, so turning paths into `Command[]` needs the same thin wrapper on top.
- If we ever do ship wasm, use the raw ABI.

## Costs beyond size

- **No tree-shaking.** Today a typesetter-only consumer pays 1.6 KB brotli, and a `parse`-only consumer pays 11.5 KB. A single `.wasm` file is all or nothing. Every `parse` user would pay for CFF, `glyf`, `gvar`, GSUB and MATH variations, unless we ship several builds selected by cargo features.
- **Async loading isn't a blocker.** `parse()` and `loadFontSubsets()` already return Promises, so instantiation can happen inside the first `parse()`. Everything else is synchronous but only runs on an already-parsed `Font`: `getGlyph`, `getGlyphID`, `getGlyphMetrics`, `getFontData`, `combineFonts` and `glyphGroupsForText`. No export would have to change signature.
- **Font bytes are copied into wasm memory.** The app loads WOFF subsets of 5–31 KB each, so the copy itself costs little. The bigger issues:
  - Wasm memory starts at 1,088 KiB.
  - It never shrinks.
  - The port has no `free`, so every parsed font stays alive forever. That happens to suit the bump allocator. Freeing fonts would need a `FinalizationRegistry`-driven `free` export, where today the GC handles it.
- **Paths have to cross the JS/wasm boundary.**
  - Interpreting a charstring and turning the `f32` path buffer into today's `Command[]` objects takes about 2–3 µs per glyph in total.
  - Coordinates become `f32` instead of `f64`. That's fine for CFF integers and 16.16 fixed-point values, but variation deltas lose precision past about 7 significant digits.
  - Building SVG `d` strings directly isn't faster: number-to-string conversion dominates.
- **Speed** (Node 22; `results/compare.txt`):
  - Parsing is 3–8× faster in wasm (0.6 ms vs 1.8–4.9 ms), but mostly because the port reads tables lazily. The JS eagerly builds MATH, the full `cmap` map and so on, and could be made lazy too.
  - Outlining every glyph is about 4× faster: 10–14 ms vs 38–62 ms for 4–5.5K glyphs. A typical formula outlines tens of glyphs and caches them, so the saving is well under 1 ms.
- **Bundlers and tooling**:
  - Vite dev aliases `@math-blocks/*` to `src/index.ts`. Every contributor would need Rust, the `wasm32` target and binaryen to run `pnpm start`, unless we commit built `.wasm` files.
  - Library builds (tsdown) would need to emit the `.wasm` as an asset loaded via `new URL(…, import.meta.url)`. Vite and webpack 5 handle that, but esbuild and plain Node need extra loader config or an `fs` fallback.
  - The alternative is inlining the wasm as base64, which costs another 26–31% compressed (7.6 → 10.0 KB brotli for the slice).
  - Vitest and jsdom tests run in Node, where `fetch(file://…)` doesn't work, so they'd need a loading path of their own.
  - There is **no Storybook setup in this repo**: no `.storybook/`, no `*.stories.*` files and no storybook dependency.
- **Debugging and contributor burden.**
  - With `panic="abort"`, a bug is a bare `unreachable` trap with no message.
  - Today's descriptive errors, such as `GlyphNotFoundError` and the "can't decompress WOFF" messages that `errors.test.ts` checks, would have to be rebuilt across the boundary.
  - Stepping through wasm in devtools needs DWARF builds and a browser extension.
  - Reviews would span two languages and two build systems, CI would need a Rust toolchain, and the parser's internals would lose TypeScript type coverage and typedoc.

## If bundle size matters, cheaper options in JS

These are leads, not measured:
- **Move `glyph-groups.json` out of the main chunk.** It's 3.8 KB of the 8.4 KB that stays in JS, and every typesetter import pulls it in. It could become a lazy import or a compact encoding.
- **Store the CFF standard strings more compactly.** They're 4.1 KB minified as an array literal. One string joined by a separator would compress better, and only glyph names use them.
- **Keep the variable-font, GSUB and MATH-variation code tree-shakeable** as #1046 and #1047 land, for example as opt-in parsers passed to `parse`, so fonts that don't use them don't pay for them. That kind of opt-in isn't possible with a single wasm binary.

## What's on the branch

- `opentype-wasm/proxy-ttf-parser/`: a `cdylib` over ttf-parser 0.25.1 with features `talc`, `bump`, `gsub` and `vars`.
- `opentype-wasm/port-slice/`: the hand port, with features `talc`, `bump`, `corefloat` and `bindgen`.
- `opentype-wasm/build-sizes.sh`: builds every wasm variant and runs `wasm-opt`. Set `WASM_OPT` and `ESBUILD`.
- `opentype-wasm/measure-js.sh`: the JS baselines. Set `PR_TREE` to a checkout with #1046 and #1047 merged.
- `opentype-wasm/js/compare.mjs`: the correctness check and timings. `js/raw-wrapper.mjs` is the hand-written glue.
- `opentype-wasm/results/`: sizes, twiggy output and the compare and timing output.
