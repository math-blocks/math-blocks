# @math-blocks/typesetter

## 0.2.4

### Patch Changes

- 8daeb37: Add `SceneGraph` helpers that decide what colors a renderer paints a scene with, so that every renderer paints it the same way. `getPlaceholderPaint(style, state)` returns which `PlaceholderColors` an empty row's placeholder is filled and outlined with. `getGroupColor`, `getGlyphColor`, `getLineColor` and `getRectPaint` resolve a node's own color against the color it inherits, and return null for `'none'`. Also adds the `PlaceholderStyle` (`'solid' | 'dashed'`) and `PlaceholderPaint` types.
- d4dfa1e: Add more `SceneGraph` helpers for renderers, so that every renderer draws a scene the same way: `getGlyphDrawing(node)` (how to draw a glyph's outline: where, how big, its stroke in font units and whether it's pending), `getInterpolatedGlyphPath(node)`, `makeGlyphPathCache(convert)` (converts each glyph's outline to a renderer's path type once per font), `getPlaceholderBox(node)` (the rounded box of an empty row's placeholder, a `SceneGraph.Box` with a corner radius), the `PLACEHOLDER_BORDER_WIDTH` and `PLACEHOLDER_DASH` constants, and the `Box` type, a rectangle in the scene's coordinates, which `CursorBox` and the placeholder boxes are.
- Updated dependencies
  - @math-blocks/editor@0.3.2

## 0.2.3

### Patch Changes

- 7a13f4c: Add `SceneGraph.getSceneBaseline(scene)`, where the math's baseline is in the drawing, in pixels from its top, for lining math up with text, and `SceneGraph.getSceneMetrics(scene)`, which returns the drawing's `width`, `height` and `baseline` in one call.

## 0.2.2

### Patch Changes

- bb8e292: In `RenderMode.Dynamic` with `emptyRowPlaceholders` on, every row is now at least as tall and deep as an empty row's placeholder, which reaches a little past the cursor. Filling in an empty row, such as an empty superscript or numerator, no longer makes the math about a pixel shorter.
- 404aa93: Hit testing reaches children that stick out of their parent's box, such as an integral's lower limit tucked under the integral sign, so a click or drag there puts the cursor in it.
- e1cf91c: Export the arithmetic a renderer needs to draw a scene from `SceneGraph`, so the SVG renderer and other renderers, such as a React Native one, draw the same thing: `getSceneOffset`, `getSceneSize` and `CURSOR_WIDTH`, the glyph stroke widths (`getStroke` and `getStrokeInFontUnits`), the box and "?" drawn for a glyph the font couldn't provide (`getPlaceholderGlyphGeometry`), a walk over a scene's distinct glyphs (`forEachGlyph`), and the default colors of the placeholders in empty rows (`PLACEHOLDER_COLORS`).
- f1dd59b: Record the edges of the selection highlight on the typeset scene as `selectionStart` and `selectionEnd`, caret-wide boxes as tall as the highlight, so that an editor can draw handles at both ends of a selection. They're the edges of what's drawn, so a selection widened to a whole fraction has them at the fraction's sides.
- 765d2ca: Export the geometry an editor needs to place the cursor from a tap or click and to keep it in view, without the DOM: `hitTestScene` and `clampToScene` take a point in pixels from the top-left of the drawn scene, and `getScrollLeftToShow`, `getCursorMargin` and the `ScrollView` type work out how far to scroll.
- b8a0703: Make the placeholder in an empty row, such as an empty denominator, as tall as the cursor instead of as tall as a digit, and draw the cursor inside it at full height. The cursor no longer grows when the first character is typed. Empty rows with placeholders are taller than before, so empty fractions, scripts and root indexes are laid out a little differently.
- Updated dependencies
  - @math-blocks/editor@0.3.1
  - @math-blocks/opentype@0.3.1

## 0.2.1

### Patch Changes

- 17a6e21: Draw large operators at their display size in display style, and place their limits with the font's limit constants.

  - **Size:** in display style, a large operator with limits, such as ∑, ∏ or ∫, now uses the smallest of its size variants that's at least the font's `DisplayOperatorMinHeight` tall, or its largest variant if none is, as the OpenType MATH spec says. ∑ and ∏ used to keep their base glyph, about 30–40% shorter than in TeX. ∫ always used its second variant, which in the TeX Gyre fonts is barely taller than the base glyph.
  - **Limits:** the limits above and below an operator used to be a fixed 6 and 4 pixels from it, whatever the font and font size. They're now placed with the font's `UpperLimitGapMin`, `UpperLimitBaselineRiseMin`, `LowerLimitGapMin` and `LowerLimitBaselineDropMin`, so they scale with the font size. The gaps are measured from the limits' ink, so the limits are in the same place in static and dynamic mode.
  - **Ids:** a display-style ∫ glyph now gets its node's id, as ∑ and ∏ already did.

- ecfc9dc: An empty delimiter, a char whose value is `''`, is typeset as TeX's null delimiter space, so a delimited node or table can have a delimiter on one side only, e.g. `\left.\frac{dy}{dx}\right|` or the `{` of `cases`, and the other side still stretches.
- 5e755bc: Add placeholders for empty rows. With the new `emptyRowPlaceholders` context option, an empty row inside the math, such as an empty numerator, subscript, limit, radicand, matrix cell, delimited group or accent base, gets a placeholder box the size of a "0" in the row's font size, taken from the font's metrics. The empty row is as wide as the box, in place of the fixed widths empty rows, fractions and radicands had before. The top-level row and the name of a command being typed never get one. The scene draws each placeholder as a `Rect` with a new `placeholder` field, `'idle'` or `'active'`, which is `'active'` in the row the cursor is in. The cursor in that row is drawn inside the placeholder. A click on a placeholder hit-tests to the start of its row. The new `showActivePlaceholder` option, which defaults to `showCursor`, turns the active state off, e.g. for a read-only editor. The option is off by default, so nothing changes unless it's turned on.
- bc00934: Put a thin space after a large operator, such as ∑, ∏ or ∫, as TeX does after an Op atom. The space is 3mu, 1/6 of an em, before a letter, a number, another large operator or a unary sign, in every style, and before a fraction, a delimited group or a matrix with delimiters, except in script styles. There's no space before an opening or closing delimiter or punctuation, and a relation, such as `=`, keeps the space it already had. This applies to large operators with limits, in display and text style, and to ones without, such as TeX's `\sum x` or `\sum_i x`, where the space goes after the scripts. A `+` or `−` right after a large operator without limits is now unary, as it already was after one with limits.
- 20c65be: Space a matrix's rows the way TeX spaces an array. Each row is now at least as tall and as deep as a strut, 0.85em and 0.35em, so rows of short cells, like x-height letters, sit 1.2em apart instead of touching. Rows that are taller or deeper than the strut, such as rows of fractions, get a 0.1em gap, TeX's `\lineskip`, so they don't touch either. The rows are spaced the same way in static and dynamic mode, so a matrix is as tall in `MathRenderer` as in `MathEditor`.
- be8304b: Draw an `operatorName` node upright as one word, with thin spaces the way TeX spaces an Op atom. There's one before it except at the start of a row or after a binary operator, a relation or an opening delimiter. There's one after it only before an ordinary char, such as the x in `\sin x`, and in `\sin^2 x` it goes after the script. A char that holds a whole name, as older trees have, is drawn the same way, where only its first letter used to be drawn. `glyphGroupsForRow` includes the letters of operator names.
- 1746565: Put space around `÷`, `∓` and the relations `∈`, `∉`, `∋`, `⊂`, `⊃`, `⊆`, `⊇`, `≈`, `≡` and `∼`, as there already was around `+`, `=` and the other operators. `∓` is unary where `±` is, such as at the start of a row.
- 78f281f: Raise an empty root index's placeholder clear of the surd. The index is raised until its ink clears the surd, but an empty row's placeholder has no glyphs, so it counted as having no ink and could sit on the surd's tick, for example in STIX Two Math. It now counts as the box it's drawn as.
- f8eba9b: Draw a Unicode spacing char, such as U+2009 thin space or U+2003 em space, as empty space of its width at the current font size, instead of looking it up in the font. A no-break space is as wide as the font's space. Spaces don't change how the atoms around them are spaced, so the minus in `x=\,-1` is still unary, and `glyphGroupsForRow` asks for no glyph groups for them.
- d93c8d2: Stop leaving empty space after a subscript that's wider than its superscript. The subscript on a glyph with an italic correction, such as an integral sign or an italic f, is shifted left by that correction, but the scripts were as wide as the subscript's box anyway, so they ended with empty space as wide as the correction: up to about 0.6em after an integral with a long lower limit, as in ∫ from x = 0 to 1. The scripts now end where the subscript or the superscript does, whichever is further right.
- Updated dependencies
  - @math-blocks/editor@0.3.0

## 0.2.0

### Minor Changes

- d72f506: Breaking: the package only ships ES modules, and its `package.json` sets `"type": "module"`. The CommonJS build and the `require` condition in `exports` are gone. `dist/index.js` and `dist/index.d.ts` are now the ES module build and its types; the separate `dist/index.mjs` and `dist/index.d.mts` files are gone. Import the package with `import`, or with `require` on Node 20.19 or later, where `require` can load ES modules.

### Patch Changes

- 91b674d: Only blend a delimiter's size variants when their outlines correspond, so that TeX Gyre Termes Math's and TeX Gyre Bonum Math's `[`, among others, are no longer drawn with a short stem.
- 2323242: Place a root's surd the same way at every font size. The gap between the radicand and the rule was a fixed 6 pixels, so the bottom of the surd sat higher than the descenders at small font sizes and well below them at large ones. The gap now comes from the font's `RadicalVerticalGap`.

  When the surd is taller than the radicand needs, because its size variants can't be interpolated or the radicand is shorter than the smallest one, the excess is split evenly between the gap and the space below the radicand in static mode, as TeX and MathML Core do. In dynamic mode, all of the excess goes into the gap, so the bottom of the surd lines up with the bottom of the cursor, about as deep as a descender, and nested roots all end at the same depth.

  A root's rule now ends where its radicand does. A radicand narrower than 30 pixels, such as `1` or `x` at small font sizes, used to be widened to 30 pixels, which left a gap after it. Only an empty radicand gets a minimum width now, and it's in ems, so it scales with the font size.

- 3e308b8: When a radical's size variants can't be blended, pick a surd tall enough to cover the radical's vertical gap and rule as well as the radicand, so that its top meets the rule without its foot floating above the radicand's bottom. This shows in Pennstander Math, whose variable font's surds can't be blended, and in Latin Modern Math.
- acb4919: Add `fontVariations` to `Context`: `typeset` draws a variable font at that location, so glyphs, metrics and `MATH` values all come from there.
- 9b2bf09: Build delimiters and radical signs from the font's glyph assembly when content is taller than their largest size variant, following the OpenType MATH spec. Before, they stopped at the largest variant, so a tall radicand stuck out below its radical sign (most noticeably in Pennstander Math) and tall content stuck out of its parentheses, brackets and matrix delimiters. A root's degree is also kept clear of an assembled radical sign. A pending assembled delimiter is marked pending as a whole: `VBox` and the scene graph's `Group` have a new optional `pending` field. Matrix delimiters are no longer sized with the radical sign's allowance for the gap and rule above a radicand, so they're as tall as the matrix instead of slightly taller.
- 49036b3: `Context` has a new `glyphStrokeWidth` option, the width of a stroke drawn around each glyph's outline as a fraction of the em, to make thin fonts such as Latin Modern Math look bolder. The layout makes room for the stroke: each glyph's advance and ink width grow by the stroke, its height and depth grow by half of it, and fraction bars, radical overbars, table rules and cancel lines thicken by it to match. The cursor, and the minimum height of rows while editing, grow by half the stroke at the top and at the bottom. `SceneGraph.processBox` takes a matching `glyphStrokeWidth` option. Glyphs that get a stroke have a new `strokeWidth` field. It defaults to 0, which changes nothing.

  A cancel line that ends partway through a row is now as thick as a fraction bar, like one that runs to the end of the row, instead of a fixed 5px.

- 53e54ca: The placeholder box drawn for a character the font can't draw is centred on the math axis, like operators and delimiters, instead of sitting on the baseline. It's the same size as before.
- 50c12a7: Fix the placement of a root's degree, which was too high. `RadicalDegreeAlgorithm.OpenType`, now the default, follows plain TeX's `\root` macro: it raises the degree's baseline by `RadicalDegreeBottomRaisePercent` of the whole radical's height minus its depth, and adds `RadicalKernBeforeDegree` before the degree. Before, it measured from the surd's baseline by a percentage of the surd's height alone. `RadicalDegreeAlgorithm.MathML` raises the degree from the bottom of the surd by that percentage of the surd's height plus depth, as MathML Core does. If the degree's ink would still overlap the surd, as on small surds in STIX Two Math, the degree is raised just enough to clear the surd's outline.
- 7fae544: A typeset `Scene` has a new `cursor` field, a `SceneGraph.CursorBox` (`x`, `y`, `width` and `height`, in the scene's coordinates). It's the cursor's box, or for a selection, a cursor-sized box at its focus, the end that moves when the selection is extended. It's set whenever the context has a `selection`, whether or not the cursor is drawn, and is `null` otherwise. `MathEditor` uses it to scroll to the cursor.
- 17d6cbd: In dynamic render mode, which the editor uses, put superscripts and subscripts on a single-character base at the same height whatever the character, as TeX does. A superscript sits at the font's `superscriptShiftUp` and a subscript at `subscriptShiftDown`, so `a²` and `b²`, and `a₁` and `g₁`, line up, and typing a different letter no longer moves the script or changes the height of the math. Before, a letter's ascender pushed its superscript up and a descender pushed its subscript down. Static render mode keeps doing that, and in both modes scripts on other bases, such as fractions, delimited groups and large operators like `∫` and `∑`, still clear the base's height and depth.
- 69d1dba: `typeset` takes a `selectionColor` option, the color a selection is highlighted with. It defaults to the system's `Highlight` color, as before.
- ac7566b: Draw the selection highlight in `scene.selection` as a single rectangle per selected row, instead of one rectangle per selected node. The rectangle covers every selected node, including sub/superscripts and fractions, and is never shorter than the cursor. This removes the gaps between the old rectangles and fixes the highlight not covering subscripts and superscripts.
- 7e96d00: `processBox` and `typeset` skip building the selection layer when there's no selection and no cursor to show. `scene.selection` is then an empty group, positioned like `scene.content`, instead of an empty copy of the content's groups.
- c00d518: Measure glyphs where the font is drawn, not where its `MATH` table describes them. In a variable font drawn away from its default location, accents pick size variants by their real width, and stretched delimiters place their parts by their real height, so that their joints overlap as the font intends. Static fonts are typeset as before.
- Updated dependencies [05ae668]
- Updated dependencies [e97146e]
- Updated dependencies [b52755d]
- Updated dependencies [4aba637]
- Updated dependencies [41bb9a4]
- Updated dependencies [5e3fbdf]
- Updated dependencies [fee5f77]
- Updated dependencies [154cf95]
- Updated dependencies [354b145]
- Updated dependencies [2878dfb]
- Updated dependencies [412f655]
- Updated dependencies [19e59c2]
- Updated dependencies [c22faa8]
- Updated dependencies [c38c6e0]
- Updated dependencies [4037cd2]
- Updated dependencies [fee5f77]
- Updated dependencies [d72f506]
- Updated dependencies [d72f506]
- Updated dependencies [d72f506]
- Updated dependencies [06758bc]
- Updated dependencies [67d7fca]
- Updated dependencies [b8bc53d]
- Updated dependencies [3c87314]
- Updated dependencies [bf18d7a]
- Updated dependencies [f2a0b0a]
- Updated dependencies [93aa67e]
- Updated dependencies [7f7c611]
- Updated dependencies [7c7bcdc]
- Updated dependencies [d6c04d0]
- Updated dependencies [5e7d637]
- Updated dependencies [0b6402e]
- Updated dependencies [86aca5f]
  - @math-blocks/editor@0.2.0
  - @math-blocks/core@0.2.0
  - @math-blocks/opentype@0.3.0

## 0.1.1

### Patch Changes

- cc25bba: Lint fix from `prefer-nullish-coalescing`: `findIntersections` defaults `translation` with `??=`. No change in behavior.
- Updated dependencies [cc25bba]
- Updated dependencies [cc25bba]
- Updated dependencies [ec79e2f]
  - @math-blocks/editor@0.1.1
  - @math-blocks/opentype@0.2.0

## 0.1.0

### Minor Changes

- 71b9d02: Build with tsdown instead of Rollup. The package now ships an ES module build (`dist/index.mjs`, typed by `dist/index.d.mts`) alongside the CommonJS build (`dist/index.js`, typed by `dist/index.d.ts`), and adds an `exports` map in `package.json` that picks the right one for `import` and `require`.

  Breaking: the `exports` map only allows importing the package root (and `package.json`). Deep imports into `dist`, such as `@math-blocks/typesetter/dist/index.js`, no longer resolve. Declaration files for internal modules, tests and stories are no longer published; `dist/index.d.ts` and `dist/index.d.mts` hold the whole public API.

### Patch Changes

- 47f0afb: Lint fixes from oxlint's type-aware rules: re-export `./types` with `export type *`, since it only has types, and replace the `@ts-expect-error` comments around the cancel line in the scene graph with a typed variable. No change in behavior.
- Updated dependencies [c162c5f]
- Updated dependencies [274cb55]
- Updated dependencies [0f5b5d2]
- Updated dependencies [71b9d02]
- Updated dependencies [71b9d02]
- Updated dependencies [71b9d02]
- Updated dependencies [47f0afb]
- Updated dependencies [47f0afb]
- Updated dependencies [47f0afb]
  - @math-blocks/opentype@0.1.0
  - @math-blocks/core@0.1.0
  - @math-blocks/editor@0.1.0

## 0.0.16

### Patch Changes

- 2ea1981: Add `glyphGroupsForRow`, which returns the glyph groups needed to typeset an editor tree, including characters the typesetter draws that aren't in the tree as characters, such as accents, the radical sign and math-italic letters.
- 5a45037: Draw characters the font can't draw, for example because their glyph group isn't loaded, as a placeholder instead of throwing. `Context` gets an optional `recordMissingGlyph` callback that's told about each one, and `Glyph` layout nodes get an optional `placeholder` field.
- Updated dependencies [737c673]
- Updated dependencies [bcbd9ca]
- Updated dependencies [7566931]
- Updated dependencies [5a45037]
- Updated dependencies [5a45037]
- Updated dependencies [feccdbb]
- Updated dependencies [dbeebb1]
- Updated dependencies [755afc9]
  - @math-blocks/opentype@0.0.15

## 0.0.15

### Patch Changes

- 7d29fdc: Add `repository`, `bugs` and `homepage` to `package.json`, so npm links to the source and the issue tracker.
- Updated dependencies [7d29fdc]
  - @math-blocks/core@0.0.13
  - @math-blocks/editor@0.0.15
  - @math-blocks/opentype@0.0.14

## 0.0.14

### Patch Changes

- Updated dependencies [295c78a]
  - @math-blocks/opentype@0.0.13
  - @math-blocks/editor@0.0.14

## 0.0.13

### Patch Changes

- Updated dependencies [7c4fdbe]
- Updated dependencies [7c4fdbe]
- Updated dependencies [0062515]
- Updated dependencies [2d0464c]
- Updated dependencies [0062515]
  - @math-blocks/editor@0.0.13
