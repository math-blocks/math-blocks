# @math-blocks/opentype

## 0.3.1

### Patch Changes

- e1cf91c: Export `lerpPath`, which interpolates between two outlines with the same commands, such as a glyph and its variation.
- d97f7b3: WOFF fonts load where `DecompressionStream` is missing, such as on Hermes, the JavaScript engine React Native and Expo Go use. Their tables are inflated with fflate there, which is loaded only on that path (about 2 KB gzipped). Browsers and Node keep using `DecompressionStream`.

## 0.3.0

### Minor Changes

- d72f506: Breaking: the package only ships ES modules, and its `package.json` sets `"type": "module"`. The CommonJS build and the `require` condition in `exports` are gone. `dist/index.js` and `dist/index.d.ts` are now the ES module build and its types; the separate `dist/index.mjs` and `dist/index.d.mts` files are gone. Import the package with `import`, or with `require` on Node 20.19 or later, where `require` can load ES modules.
- 7c7bcdc: `parse()` now returns a variable font at its Regular instance instead of at the font's default location, which is often an extreme of its axes, such as its thinnest weight. It's the named instance called "Regular", else the one whose weight matches the font's `OS/2` weight class, else the default location. Axes left out of `atLocation` take the Regular instance's values. This changes how existing callers draw variable fonts.
- d6c04d0: `parse` reads fonts with TrueType (`glyf`) outlines as well as CFF ones, such as `.ttf` math fonts. Their glyphs' paths use quadratic (`Q`) commands, and their advance widths come from `hmtx`. A variable font is read at its default location.

  `Font` has a new `familyName` field, from the font's `name` table (or, failing that, its CFF top DICT). `combineFonts` uses it to check that subsets come from the same font.

  Breaking: `Font.cff` is now optional, because fonts with TrueType outlines have no CFF table. Code that reads `font.cff` needs to handle `undefined`, for example with `font.cff?.topDict`. TrueType glyphs' `name` is an empty string.

- 5e7d637: Add variable-font axes and locations to `Font`: `variationAxes`, `namedInstances`, `location` and `atLocation(location)`, which returns the font with its glyph outlines and advances varied at that location. These are required fields, so code that builds its own `Font` objects needs them too. The code for variable fonts is loaded with a dynamic `import()`, so the build has more than one file.

### Patch Changes

- 67d7fca: Fix the glyph names that `getGlyph` returns. The table of CFF standard strings was incomplete and had typos, so many glyphs whose names are standard strings got a wrong name or `undefined` (e.g. `hypen` instead of `hyphen`, `undefined` instead of `plus`). GID 0 is now named `.notdef` instead of `''`.
- b8bc53d: `parse` reads more CFF fonts, and `getGlyph` draws glyphs it used to throw on:

  - Glyphs whose charstrings call global subroutines (`callgsubr`) used to throw `Unrecognized operator: 29`. The CFF parser now reads the Global Subr INDEX. It also throws `no data for subr = N` for a local subroutine one past the end of the Subrs INDEX, instead of reading past it, and reads an empty INDEX correctly. Both `callsubr` and `callgsubr` now take the subroutine number from the top of the stack and leave the operands below it for the subroutine; `callsubr` used to take the bottom operand.
  - Glyphs that use the flex operators (`flex`, `hflex`, `hflex1` and `flex1`) used to throw `Unrecognized operator: 12 …`. Each one is now drawn as two cubic Béziers. In STIX Two Math, this fixes the monospace mathematical alphanumerics (U+1D670–U+1D6A3).

- 3c87314: `combineFonts` supports `atLocation`: a combined variable font moves every subset to the location, and `withGroup` adds new subsets at the combined font's location.
- bf18d7a: `Font` has an `hhea` field with the font's horizontal header: its `ascender`, `descender`, `lineGap` and other font-wide horizontal metrics, in font units. The `HheaTable` type is exported. `parse` now reads the `hhea` table, which every OpenType font has, and throws if it's missing.
- f2a0b0a: A variable font's `atLocation` also varies its `MATH` values, through `GDEF`'s item variation store, and swaps in the glyphs its `rvrn` feature selects at that location: in `getGlyphID`, size variants and assembly parts. A swapped-in glyph without a top accent attachment uses the attachment of the glyph it replaces.
- 93aa67e: `parse` no longer throws `Invalid coverageFormat` on fonts whose MATH table has a NULL (0) offset for an optional subtable, such as Lete Sans Math Bold, Luciole Math Bold, Concrete Math Bold and XITS Math Bold. A NULL vertical or horizontal variants Coverage offset now means no glyph has constructions in that direction, a NULL ExtendedShapeCoverage offset means no glyph is an extended shape, and a NULL MathItalicsCorrectionInfo offset means no glyph has an italic correction. NULL MathGlyphInfo and MathVariants offsets in the MATH header are read as empty tables too.
- 7f7c611: Read the MATH table's top accent attachments and math kerns, and keep the variation indices of MATH values in variable fonts. `MathValueRecord` gains an optional `variationIndex`, `Font.math` gains `constantRecords`, and `Font.math.glyphInfo` gains `getTopAccentAttachment` and `getKernInfo`.

## 0.2.0

### Minor Changes

- ec79e2f: Read WOFF 1.0 fonts. `parse` (and so `loadFontSubsets`) now accepts a `.woff` file as well as a raw OpenType `.otf` file, decompressing its tables with `DecompressionStream`.

  Breaking: `fromBaseUrl` now fetches `${baseUrl}/${group}.woff` by default instead of `.otf`. Pass the new `{format: 'otf'}` option to keep fetching `.otf` files. The new `FontFormat` and `FromBaseUrlOptions` types are exported.

### Patch Changes

- cc25bba: Lint fix from `prefer-nullish-coalescing`: the CFF table parser creates its shared `TextDecoder` with `??=`. No change in behavior.

## 0.1.0

### Minor Changes

- 71b9d02: Build with tsdown instead of Rollup. The package now ships an ES module build (`dist/index.mjs`, typed by `dist/index.d.mts`) alongside the CommonJS build (`dist/index.js`, typed by `dist/index.d.ts`), and adds an `exports` map in `package.json` that picks the right one for `import` and `require`.

  Breaking: the `exports` map only allows importing the package root (and `package.json`). Deep imports into `dist`, such as `@math-blocks/opentype/dist/index.js`, no longer resolve. Declaration files for internal modules, tests and stories are no longer published; `dist/index.d.ts` and `dist/index.d.mts` hold the whole public API.

### Patch Changes

- c162c5f: `parse` reads more fonts' character maps. Besides the Windows (3, 10) and (3, 1) cmap subtables, it now reads the Unicode-platform (0, 4), (0, 6) and (0, 3) subtables, and cmap format 13 (many-to-one range mappings, used by last-resort fonts). It picks the first of (3, 10), (0, 4), (0, 6), (3, 1) and (0, 3) whose subtable is in format 4, 12 or 13. When none is readable, the error lists the records and formats it found.

  `parse` also rejects a format 12 or 13 subtable with a group that ends before it starts or goes past U+10FFFF, with a "Malformed cmap" error. Before, a corrupt group could make `parse` loop for billions of iterations.

- 0f5b5d2: When a subset fails to load or parse, `loadFontSubsets` now rejects with an error that names it, such as `Couldn't parse the "calculus" font subset: No Unicode cmap subtable. …` or `Couldn't load the "calculus" font subset: Failed to fetch`. The original error is the new error's `cause`.

  `fromBaseUrl`'s error for a failed response is now `Couldn't fetch <url>: <status> <statusText>`, since `loadFontSubsets` adds the subset's name.

- 47f0afb: Lint fix from oxlint's type-aware rules: the `ByteSource` that `parse` wraps around an `ArrayBuffer` returns `Promise.resolve(buffer)` instead of using an `async` function. No change in behavior.

## 0.0.15

### Patch Changes

- 737c673: Cache glyph metrics in fonts returned by `parse`. `font.getGlyphMetrics()` now works out a glyph's metrics once and returns the same object on later calls, instead of scanning the glyph's outline every time. Typesetting makes hundreds of these calls per render.
- bcbd9ca: `parse` now reads fonts that only have a BMP-only cmap subtable (platform 3, encoding 1, format 4). It still prefers the platform 3, encoding 10 (format 12) subtable, and falls back to format 4 when a font has no format 12 subtable, or has a (3, 10) subtable in another format. Before, fonts without a format 12 subtable failed with "Missing encoding record for platformID = 3, encodingID = 10".
- 7566931: Add `combineFonts`, which combines the font subsets that have been loaded so far into one `Font` (a `CombinedFont`). More subsets can be added later with `withGroup`, and glyph IDs stay the same as groups are added. `getGlyphID` throws a `GlyphGroupNotLoadedError`, naming the group to load, for a character whose subset isn't loaded yet. Also add `getGlyphGroup`, which returns the group a code point belongs to, and `glyphGroupsForText`, which lists the groups needed to render a string.
- 5a45037: Add `GlyphNotFoundError`, which `getGlyphID` now throws for a character the font can't draw. The message is unchanged. `GlyphGroupNotLoadedError` is now a kind of `GlyphNotFoundError`, so one check handles both.
- 5a45037: Fix `loadFontSubsets` throwing "data.arrayBuffer is not a function" when a loader returns an `ArrayBuffer` created in another realm, such as an iframe or a worker.
- feccdbb: Add `loadFontSubsets`, which loads the font subsets for a list of glyph groups (always including "base") and combines them into a `CombinedFont`, and `fromBaseUrl`, which returns a loader that fetches subsets from a folder of subset files.
- dbeebb1: Fix `loadFontSubsets` in browsers and in jsdom. It imported `Blob` from Node's `buffer` module, so bundlers included a polyfill that fails as the page loads ("global is not defined"). It now parses the subsets' ArrayBuffers directly, without a Blob.

  `parse` now also accepts an ArrayBuffer, and the type of what it reads is exported as `ByteSource`. Blobs work as before.

- 755afc9: Add `glyphGroups`, the groups of characters that the font subsets in `assets/subsets/` are split into, and fix `parse` failing on some valid fonts, such as fonts subset with fontTools:

  - Read CFF charset format 1, which used to throw "Can't parse charset format 1 yet".
  - Read the `MATH` table's glyph info (italic corrections and extended shapes) wherever its subtables are stored. `parse` used to assume they come before the `MathVariants` subtable, and read past the end of its data otherwise.

## 0.0.14

### Patch Changes

- 7d29fdc: Add `repository`, `bugs` and `homepage` to `package.json`, so npm links to the source and the issue tracker.

## 0.0.13

### Patch Changes

- 295c78a: Fix `parse` reading negative 2-byte integers in CFF Top and Private DICTs as large positive numbers. For example, a subset of STIX Two Math reported a `FontBBox` of `[-978, 63895, 3072, 2627]` instead of `[-978, -1641, 3072, 2627]`.
