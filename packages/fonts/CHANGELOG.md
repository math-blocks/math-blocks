# @math-blocks/fonts

## 0.1.1

### Patch Changes

- 76da5d9: Add React Native entries, one per font, e.g. `@math-blocks/fonts/native/stix-two-math`. Each imports that font's subsets by literal paths, which Metro needs to bundle them, and exports them by glyph group, e.g. `stixTwoMath.base`. An app bundles only the fonts it imports. The main entry doesn't change, so web bundlers never see the `.woff` imports.

## 0.1.0

### Minor Changes

- d72f506: Breaking: the package only ships ES modules, and its `package.json` sets `"type": "module"`. The CommonJS build and the `require` condition in `exports` are gone. `dist/index.js` and `dist/index.d.ts` are now the ES module build and its types; the separate `dist/index.mjs` and `dist/index.d.mts` files are gone. Import the package with `import`, or with `require` on Node 20.19 or later, where `require` can load ES modules.
- 203258b: Pennstander Math now ships as its variable font, with weight (`wght`), math weight (`MWGT`) and math slant (`MLNT`) axes. Its folder (`pennstander-math`) and family name ("MathBlocks Math G") are unchanged, and `@math-blocks/opentype` draws it at its Regular instance by default, with the same advances as before. But its subsets now have TrueType outlines and variation data, they're about twice the size (130 KB in all, up from 66 KB), some glyphs' outlines differ slightly from the old static build's, and its `source` is now `PennstanderMathVF.ttf`.

### Patch Changes

- 7bf8233: Pennstander Math's subsets no longer include the `BASE` table, which math-blocks doesn't read. Each subset is 112 bytes smaller, and nothing renders differently.
- 26ad15e: Add Pennstander Math, a rounded, handwriting-style math font by Julius Ross, based on Grandstander by Etcetera Type Co. Its subsets are in `subsets/pennstander-math/` with the family name "MathBlocks Math G", and it's in `fonts`, `FONT_FOLDERS` and the `FontFolder` type as `'pennstander-math'`. It's under the SIL Open Font License 1.1.

## 0.0.1

### Patch Changes

- c7483d5: New package: the math font subsets as WOFF (`.woff`) files, for every font math-blocks supports, with their licences. It exports the list of fonts (`fonts`, `getFont`), the folder names (`FONT_FOLDERS`, `isFontFolder`, and the `FontFolder` union type), and `subsetPath` for finding a subset file in the package, so apps can serve the files and load them with `loadFontSubsets` from `@math-blocks/opentype`.
