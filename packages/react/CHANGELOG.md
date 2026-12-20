# @math-blocks/react

## 0.5.2

### Patch Changes

- 8daeb37: `MathView` and `MathEditor` pick the colors of empty-row placeholders and lines with the shared `SceneGraph` paint helpers from `@math-blocks/typesetter`. What they draw doesn't change.
- d4dfa1e: `MathView` and `MathEditor` draw glyphs and empty-row placeholders with the shared `SceneGraph` helpers from `@math-blocks/typesetter`. What they draw doesn't change.
- 1377e41: `MathEditor` typesets its math with `useEditorScene` from `@math-blocks/react-common`, the same hook as the React Native editor. It now typesets again only when the state or a prop that changes the layout changes, rather than on every render.
- Updated dependencies
  - @math-blocks/editor@0.3.2
  - @math-blocks/react-common@0.0.3
  - @math-blocks/semantic@0.4.2
  - @math-blocks/tex@0.5.0
  - @math-blocks/typesetter@0.2.4

## 0.5.1

### Patch Changes

- 31b397e: `MathView` typesets with `typesetMath` from `@math-blocks/react-common`, the same code as the React Native `MathView`. It draws the same as before.
- Updated dependencies
  - @math-blocks/react-common@0.0.2
  - @math-blocks/typesetter@0.2.3

## 0.5.0

### Minor Changes

- f97763c: Rename `MathRenderer` to `MathView`, to match `@math-blocks/react-native`. Replace `import { MathRenderer } from '@math-blocks/react'` with `import { MathView } from '@math-blocks/react'`; its behaviour is unchanged.

  The `row` prop of `MathView`, `MathEditor` and `MathInput` is now `math`: replace `row={...}` with `math={...}`. `MathInput`'s `readOnly` is now `readonly`, as on `MathEditor`.

### Patch Changes

- e3531bf: Support React 19 as well as React 18: the `react` peer dependency is now `^18.0.0 || ^19.0.0`. SVG element IDs are the same on both versions.
- b8a0703: With `emptyRowPlaceholders` set to `"solid"` (the default) or `"dashed"`, the placeholder box in an empty row is now as tall as the cursor, and the cursor inside it is as tall as the cursor anywhere else, instead of about half as tall.
- 9fdf136: `MathEditor`, `MathRenderer` and their copy and paste use the key mapping, commands, handle core and clipboard TeX now exported from `@math-blocks/editor` and `@math-blocks/tex`. `MathEditorHandle` and `EditorCommand` are still exported, and behaviour doesn't change.
- 765d2ca: `MathEditor` and `MathRenderer` hit-test, clamp drags and scroll to the cursor with the functions now exported from `@math-blocks/typesetter`. Their behaviour doesn't change.
- e1cf91c: `MathRenderer`, `MathEditor` and `MathInput` draw scenes with the helpers now exported from `@math-blocks/typesetter` and `@math-blocks/opentype`. What they draw doesn't change.
- 7e496b7: `FontDataContext` and `MathEditor`'s state and undo history now come from `@math-blocks/react-common`. `FontDataContext` is still exported from `@math-blocks/react`, so imports don't change.
- Updated dependencies
  - @math-blocks/editor@0.3.1
  - @math-blocks/typesetter@0.2.2
  - @math-blocks/opentype@0.3.1
  - @math-blocks/react-common@0.0.1
  - @math-blocks/semantic@0.4.1
  - @math-blocks/tex@0.4.1

## 0.4.0

### Minor Changes

- 3bddc0c: In `MathEditor`, `\sum`, `\prod`, `\int` and `\lim` insert a big operator with the cursor in its lower limit. In display style it's drawn large with its limits above and below, as in TeX. The keypad's Limit key inserts the same node as `\lim`. In the MathML, an integral with limits puts them beside it, in `<msubsup>` or `<msub>`, as they're drawn, and an empty upper limit is left out.
- b6b9221: `MathEditor` and `MathInput` now draw empty rows with solid placeholders by default: `emptyRowPlaceholders` defaults to `'solid'` instead of `'none'`. Each empty row inside the math, such as an empty numerator, subscript or matrix cell, shows a light gray box, as in MathQuill, and the empty row is as wide as the box. Pass `emptyRowPlaceholders="none"` to keep empty rows blank. `MathRenderer` still defaults to `'none'`.

### Patch Changes

- 399400a: A mouse down in a `MathEditor` outside its math, such as in the space to the right of the math when a grid or flex layout stretches the editor, now puts the cursor at the nearest point of the math. Before, it left the cursor where it was, so a drag that started past the end of the math selected from the old cursor position instead of from the end.
- 45401ee: `MathEditor` shows a text cursor when the mouse is over it, and a drag to select now follows the mouse outside the editor: moving past the math selects to its start or end, and letting go anywhere ends the drag. Before, letting go outside the editor left the selection following the mouse when it came back. A mouse down on the editor also focuses it straight away, so a drag that ends outside it still leaves it focused. Only the main mouse button selects: a right-click keeps the selection, so Copy in the context menu copies it. `MathEditor` and `MathRenderer` also end a drag when the mouse moves with no button held, so a mouseup the page missed, e.g. after the window lost focus, no longer leaves the selection following the mouse.

  `MathEditor` takes an optional `frameRef` prop: the element that frames it, such as a box with padding. A mouse down on the frame outside the math focuses the editor at the nearer end of the math, and dragging from there into the math selects.

  `MathInput` shows a text cursor over a read-only input as well, and a drag that starts on its padding now selects from the nearer end of the math, through `frameRef`.

- 61e907f: Double-clicking a `MathEditor`, on the math or on empty space beside it, selects all of the math, as it does in a `MathRenderer`. Before, a double-click only put the cursor where it was clicked. A read-only editor selects too, so its math can be copied.
- 7620f0c: Add placeholders for empty rows. With the new `emptyRowPlaceholders` prop on `MathEditor`, `MathInput` and `MathRenderer`, and the new `EmptyRowPlaceholders` type, a box is drawn in each empty row inside the math, such as an empty numerator, subscript, limit, radicand or matrix cell, so that users can see where the rows are. The styles are `'solid'` (a light gray box that disappears in the row the cursor is in, as in MathQuill), `'dashed'` (a dashed gray outline, blue and filled light blue in the row the cursor is in while the editor has focus) and `'none'` (blank). It defaults to `'none'`, so nothing changes unless the prop is set. A read-only editor or `MathRenderer` never shows the active state. The colours can be set with the `--math-placeholder-*` CSS variables, and follow the light or dark colour scheme by default. Placeholders aren't in the hidden MathML or the copied math.
- 20d52d6: In `MathEditor`, pressing `/` after a large operator, such as ∑, ∏, ∫ or lim, now only takes what comes after the operator and its limits as the numerator, instead of the whole sum. This comes from the fix in `@math-blocks/editor`.
- ee400ce: Add `MathInput`, a `MathEditor` packaged as a form input. It has a placeholder (text or any React node, with `aria-placeholder`), three sizes, three variants (outlined, filled and underlined), a focus ring, disabled, read-only and invalid states, an inline mode for a blank in a sentence, and a click on the box outside the math focuses the editor at the nearer end. It can be restyled with `--math-input-*` CSS variables, state data attributes, named parts (`data-scope="math-input"` and `data-part`) with `classNames`, or `unstyled`. `MathEditor` takes new `aria-label`, `aria-labelledby`, `aria-describedby`, `aria-placeholder`, `aria-invalid` and `aria-disabled` props for its textbox, and sets `aria-readonly` when it's read-only.
- 0a305d5: In the MathML for screen readers and the clipboard, `lim` with a limit below it is an operator, `<mo>lim</mo>`, instead of an identifier, `<mi>lim</mi>`. That's how TeX-to-MathML converters print it, so screen readers can recognise the limit and read, for example, "the limit as x approaches 0 of x". A crossed-out `lim` keeps its `<mi>`. `lim` without a limits node, such as `\limsup` with a subscript, is still a name.
- 2733f63: The MathML that `MathRenderer` renders for screen readers gives a Unicode space, such as U+2009 thin space, as an `<mspace>` with its width in em instead of an `<mo>`, so screen readers skip it. Spaces next to each other, such as the two em spaces `\qquad` is read as, are one `<mspace>` as wide as all of them, and a no-break space is an `<mtext>`. The widths come from the same table as the typesetter's. A space between a function name and its argument, as in `\sin\,x`, no longer stops the function application (U+2061) from being added.
- be8304b: The hidden MathML for screen readers prints an `operatorName` node as one `<mi>`, such as `<mi>sin</mi>`. A function name, whether it's an operator name or typed letter by letter, is followed by U+2061 FUNCTION APPLICATION (`<mo>&#x2061;</mo>`) when an argument comes after it, so screen readers read `\sin x` as "sine of x". `mod` doesn't get one, since it's a binary operator.
- Updated dependencies
  - @math-blocks/editor@0.3.0
  - @math-blocks/semantic@0.4.0
  - @math-blocks/tex@0.4.0
  - @math-blocks/typesetter@0.2.1

## 0.3.0

### Minor Changes

- d72f506: Breaking: the package only ships ES modules, and its `package.json` sets `"type": "module"`. The CommonJS build and the `require` condition in `exports` are gone. `dist/index.js` and `dist/index.d.ts` are now the ES module build and its types; the separate `dist/index.mjs` and `dist/index.d.mts` files are gone. Import the package with `import`, or with `require` on Node 20.19 or later, where `require` can load ES modules.
- 7fae544: `MathEditor` scrolls math that's wider than the editor and keeps the cursor in view ([#904](https://github.com/math-blocks/math-blocks/issues/904)).

  - The editor is never wider than its container. Up to that width, or a `max-width` set in `style` or `className`, it grows to fit its math. Past it, the math scrolls sideways inside the editor. After every change (typing, moving the cursor, selecting, undo, or a new `row`), and when the editor gets narrower or wider, it scrolls just enough to keep the cursor, or the moving end (focus) of a selection, in view, with half an em of space beside it. The math can also be scrolled with a trackpad, Shift + mouse wheel, a scrollbar or a swipe, which doesn't move the cursor.
  - New `onCursorMove(rect)` prop, called after rendering whenever the state changes or the cursor moves, with the cursor's box in the viewport (a `CursorRect`, also exported), e.g. to show something beside the cursor without looking for it in the editor's markup.

  Breaking: an editor whose math is wider than its container used to draw past it, over whatever was beside it, and now scrolls instead. The editor's box uses `box-sizing: border-box`, `max-width: 100%` and `min-width: 0`, so a `width` given in `style` or `className` now includes its border and padding, and the editor can shrink in a flex or grid layout. These rules have no specificity, so a `max-width` (or `min-width` or `box-sizing`) from `style` or a `className` class overrides them, whatever order the stylesheets load in. The math's `<svg>` is now inside a `<div>`, the scroll container, rather than directly inside the editor's box.

- b746242: `MathEditor` handles typing, shortcuts, the mouse, cut, paste and `MathKeypad` through the same path as `MathEditorHandle`, so every change is applied to the latest state, recorded in the undo history and passed to `onChange` the same way.

  - `MathKeypad` changes the editor through its handle instead of sending fake key events and `editing` events to whatever element had focus. With no props it still types into whichever `MathEditor` has focus, so one keypad serves every editor on the page. It no longer changes a `readonly` editor. Pass `editor`, the ref passed to a `MathEditor`, to tie it to that editor instead; then it works whether or not the editor has focus and, like other calls to the handle, also changes a `readonly` editor.
  - New: `getFocusedEditor()` returns the handle of the `MathEditor` that has focus, or `null` when none does or it's `readonly`. Toolbars use it to act on whichever editor the user is in, e.g. `getFocusedEditor()?.apply({type: 'Cancel'})`.
  - Breaking: `MathEditor` no longer listens for `editing` and `formatting` events on `window`. Every editor on a page used to react to them. Use the handle instead, e.g. `getFocusedEditor()?.apply({type: 'Color', color})` or `editorRef.current?.apply({type: 'Cancel'})`.
  - `onChange` is now called for every change to the state, including selecting with the mouse, keypad keys and releasing Shift, which didn't call it before. Dragging a selection calls it on each mouse move that changes the selection. Those calls only change `selection`, not `row`, so an app that re-parses or saves in `onChange` can skip them by comparing `row` with the last one it saw. A key that changes nothing no longer calls it.
  - Fix: typing right after a handle call, before the editor re-renders, builds on what the call did instead of the state from the last render.
  - Typed characters go through `Editor.textToActions`, the same mapping `insert` uses (`-` → `−`, `*` → `·`, brackets pair up). Typing behaves the same.

- f13975f: `MathKeypad` is redesigned. Its keys are rounded squares, its symbols are drawn in the math font from `FontDataContext` (the same font as the editor), and tabs switch between six palettes:

  - Operators: arithmetic and relations, such as ±, ≠ and ≤.
  - Structures: fraction, square root, nth root, superscript, subscript, parentheses, brackets, braces, absolute value and prime.
  - Greek letters.
  - Calculus: ∑, ∏, ∫, ∬, ∮, ∂, ∇, ∞, primes and lim.
  - Matrices: insert a 2×2 or 3×3 matrix with brackets or parentheses, and add or delete rows and columns next to the cursor, with an icon for each.
  - Style: color the selection, remove its color, and cancel or uncancel it, which apps used to build their own buttons for.

  Each key and tab has an accessible name and a tooltip, and the arrow keys, Home and End move between tabs. Breaking: most keys are now on a tab other than the first, and the matrix keys no longer show text labels such as "+ bmatrix".

  The keypad follows the system's light or dark setting. Set `data-theme="light"` or `data-theme="dark"` on an element around it to override that.

### Patch Changes

- 26222bb: Copying a selection in `MathEditor` puts it on the clipboard as TeX (`text/plain`) and MathML (`text/html`), like `MathRenderer`. Cutting copies the selection and then deletes it.
- 3065b2c: `MathEditor` takes a `ref`, which gives a `MathEditorHandle` for driving the editor from code, e.g. from an on-screen keypad, a tutorial or a test, without faking key events or moving focus ([#950](https://github.com/math-blocks/math-blocks/issues/950), [#898](https://github.com/math-blocks/math-blocks/issues/898)).

  - `apply(actions)` applies one editor action, or several in order, against the latest state, as one update: one undo step and one `onChange` call.
  - `run(command)` runs a named command, such as `'moveRight'`, `'extendToEnd'`, `'insertFraction'`, `'selectAll'` or `'undo'`. The commands are the ones keyboard shortcuts run, plus moving one step, deleting backward and forward, and inserting a fraction, square root, subscript or superscript. The new `EditorCommand` type lists them.
  - `insert(text)` inserts text at the cursor, as typing it would.
  - `getState()` returns the current `row`, cursor and selection, `canUndo()` and `canRedo()` say whether there's anything to undo or redo, and `focus()` and `blur()` focus and blur the editor.

  The methods work with or without focus and while the editor is `readonly`. Calls in a row each see the state the previous one left, even before the editor re-renders. The `MathEditorHandle` and `EditorCommand` types are exported. `MathEditor` is now a `forwardRef` component.

- 41bb9a4: Pasting into `MathEditor` reads the clipboard's text as TeX and inserts its math at the cursor, or in place of the selection. Delimiters such as `$…# @math-blocks/react and `$…$` around the whole text are dropped.
- 9084408: Add a `renderMode` prop to `MathEditor`. It defaults to `RenderMode.Dynamic`, as before, which makes every row at least as tall and deep as the cursor so that typing a letter with an ascender or a descender doesn't change the size of the math. `RenderMode.Static` typesets each row only as tall and deep as its contents, as `MathRenderer` does by default.
- 594fad1: `MathEditor` highlights a selection in the page's own `::selection` background color, if it sets one, the way selected text in an input is highlighted. A new `selectionColor` prop sets a color of your own instead.
- acb4919: Add a `fontVariations` prop to `MathRenderer` and `MathEditor`, which draws a variable font at a location, e.g. `{ wght: 600 }`. A new `cssFontSettings` prop (`'off'`, the default, `'read'` or `'observe'`; the `CssFontSettings` type is exported) also takes axes the prop leaves out from CSS `font-variation-settings` where the component is. With `'observe'`, the components notice when it changes, using `style-observer`, which is loaded only once a component asks for it. `MathEditorHandle` gets a `refresh()` method, and the new `refreshFontSettings()` re-reads the CSS for every component that reads it.
- 49036b3: `MathRenderer` and `MathEditor` take a `glyphStrokeWidth` prop that strokes each glyph's outline in its own colour, as a fraction of the em, to make thin fonts such as Latin Modern Math look bolder. `SceneRenderer` draws the stroke for glyphs the typesetter gave a `strokeWidth`. Pending glyphs are still dimmed evenly, with the fill and stroke composited together. It defaults to 0, which changes nothing.
- 354b145: A text selection that reaches a `MathRenderer`'s hidden MathML, but not the drawn math, no longer highlights the math or copies its TeX.
- abba7dc: `MathEditor` has keyboard shortcuts that follow the platform's own text fields, with a part of the math (numerator, exponent, …) working like a word and everything in the editor like the line. They only fire while the editor has focus.

  - macOS: `Option+←/→` move to the start or end of the current part, and keep going into the previous or next part when pressed again, like moving by word, `Cmd+←/→`, `Cmd+↑/↓` and `Ctrl+A/E` to the start or end of everything, and `Shift` with these extends the selection. `Cmd+A` selects all, and `Cmd+Z` / `Cmd+Shift+Z` undo and redo. `Home` and `End` do nothing, as in a macOS text field.
  - Windows and Linux: `Home` / `End` move to the start or end of the current part, `Ctrl+←/→` do too and keep going into the previous or next part, like moving by word, `Ctrl+Home` / `Ctrl+End` to the start or end of everything, and `Shift` with these extends the selection. `Ctrl+A` selects all, and `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` undo and redo.
  - Everywhere: `Shift+←/→` extend the selection, and `Tab` / `Shift+Tab` move out of the current part (only when the cursor is in one).
  - New `shortcuts` prop on `MathEditor`: `false` turns them off, and an object rebinds commands or turns them off with `null`.
  - New `getShortcuts(shortcuts?, {platform?})` lists the active shortcuts, with descriptions and labels formatted for the platform, for a help screen. `getDefaultShortcuts(platform?)` and the `Shortcut`, `ShortcutBindings`, `ShortcutCommand`, `ShortcutPlatform` and `ShortcutsConfig` types are exported too.
  - Fix: a character typed with Ctrl (but not AltGr) or Cmd held, such as Ctrl+C, no longer inserts the character, and an arrow key with Alt, Ctrl or Cmd held no longer moves the cursor one step unless it's a shortcut. So `Alt+←` on Windows is left to the browser.

- 9b2bf09: Dim a pending delimiter built from a glyph assembly as a whole, by putting the pending style on its group rather than on each part, so that the parts don't look darker where they overlap.
- 96b218b: Copying math selected in a `MathRenderer` puts it on the clipboard as TeX (`text/plain`) and as MathML (`text/html`).
- beccc91: Double-clicking the math in a `MathRenderer` selects all of it, so it can be copied without dragging across it.
- 63db88f: The page's text selection now takes in `MathRenderer`'s math. A selection across text and math highlights each expression it covers, and copying it puts each expression's TeX on the clipboard in its place, in order (e.g. `Solve $x^{2}+1=0$ for x`), with MathML in the HTML. A drag that starts in the math and leaves it for the surrounding text becomes such a selection. The hidden MathML for screen readers is now `user-select: none`, so it's never copied as text such as `x2+1`; what screen readers read is unchanged.
- b16c8fe: Fix how Safari highlights a drag from `MathRenderer`'s math to the text after it. Safari highlighted the text before the math too, and tinted the math under its own highlight.
- 69d1dba: `MathRenderer` highlights selected math in the page's own `::selection` background color, if it sets one, so that it matches selected text. That covers a text selection that takes in the math, a selection the user makes in the math, and a selection passed as the `selection` prop. A new `selectionColor` prop sets a color of your own instead.
- 108b8da: When a text selection takes in `MathRenderer`'s math, the math's highlight covers the whole SVG, so that it meets the highlight of the text on either side without a gap.
- 3d52d11: Users can select math in a `MathRenderer` by dragging across it. The selection follows the math's structure, as in `MathEditor`, and is highlighted the same way. A new `selectable` prop (default `true`) turns this off for math that's decorative or part of a control. A `selection` passed as a prop is drawn in place of the user's.
- 97b1783: `MathEditor` now turns mouse input into a selection with a hook it will share with `MathRenderer`. Its behavior doesn't change.
- 7e96d00: `SceneRenderer`, and so `MathRenderer` and `MathEditor`, no longer render the selection layer when it's empty. This roughly halves the number of `<g>` elements for math with nothing selected.
- Updated dependencies [91b674d]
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
- Updated dependencies [d72f506]
- Updated dependencies [d72f506]
- Updated dependencies [d72f506]
- Updated dependencies [06758bc]
- Updated dependencies [f933327]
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
- Updated dependencies [2323242]
- Updated dependencies [3e308b8]
- Updated dependencies [4aba637]
- Updated dependencies [4aba637]
- Updated dependencies [0b6402e]
- Updated dependencies [fee5f77]
- Updated dependencies [86aca5f]
- Updated dependencies [acb4919]
- Updated dependencies [9b2bf09]
- Updated dependencies [49036b3]
- Updated dependencies [53e54ca]
- Updated dependencies [50c12a7]
- Updated dependencies [7fae544]
- Updated dependencies [17d6cbd]
- Updated dependencies [69d1dba]
- Updated dependencies [ac7566b]
- Updated dependencies [7e96d00]
- Updated dependencies [c00d518]
  - @math-blocks/typesetter@0.2.0
  - @math-blocks/editor@0.2.0
  - @math-blocks/core@0.2.0
  - @math-blocks/opentype@0.3.0
  - @math-blocks/semantic@0.3.0
  - @math-blocks/tex@0.3.0

## 0.2.0

### Minor Changes

- ca4e125: `MathRenderer` is now readable by screen readers. Next to its SVG it renders the math as Presentation MathML, visually hidden, and marks the SVG `aria-hidden` so the math isn't read twice. Screen readers that support MathML (VoiceOver with Safari, NVDA with MathCAT, JAWS) can move through the parts of an expression and show it in braille. Pass the new `aria-hidden` prop to leave the MathML out, for decorative math or when the page provides its own alternative.

  Breaking: `MathRenderer` now renders two elements instead of one, the `<svg>` followed by a visually hidden `<span>` that holds the `<math>`. The `<span>` is absolutely positioned and takes up no space, and a forwarded `ref` still points at the `<svg>`. But code that expects `MathRenderer`'s output to be a single element, such as `container.firstChild` in tests or CSS sibling selectors like `:last-child`, may need updating. The `<svg>` also gains `aria-hidden="true"`.

### Patch Changes

- Updated dependencies [cc25bba]
- Updated dependencies [cc25bba]
- Updated dependencies [cc25bba]
- Updated dependencies [ec79e2f]
  - @math-blocks/editor@0.1.1
  - @math-blocks/opentype@0.2.0
  - @math-blocks/typesetter@0.1.1
  - @math-blocks/tex@0.2.1

## 0.1.0

### Minor Changes

- 71b9d02: Build with tsdown instead of Rollup. The package now ships an ES module build (`dist/index.mjs`, typed by `dist/index.d.mts`) alongside the CommonJS build (`dist/index.js`, typed by `dist/index.d.ts`), and adds an `exports` map in `package.json` that picks the right one for `import` and `require`.

  Import the stylesheet with `import '@math-blocks/react/index.css'`. The CSS module class names in it have changed (for example `editor-module_container__UsRAy` is now `rpWC2q_container`), so don't rely on the generated names.

  Breaking: the `exports` map only allows importing the package root, `index.css` and `package.json`. Deep imports into `dist`, such as `@math-blocks/react/dist/index.js` or `@math-blocks/react/dist/index.css`, no longer resolve. Declaration files for internal modules, tests and stories are no longer published; `dist/index.d.ts` and `dist/index.d.mts` hold the whole public API.

### Patch Changes

- 1351c0c: Fix `GlyphDefsProvider` painting one frame with no glyph definitions on first render. The provider's hidden `<svg>` now picks up the definitions that renderers add on mount before the browser paints, so math no longer flashes blank when a page loads.
- 1da15cd: `MathRenderer` and `MathEditor` render faster and produce smaller SVG markup. `SceneRenderer` now draws the scene with plain functions instead of one React component per node, so React creates one fiber per SVG element and none for wrappers. On a page of 100 expressions, rendering takes about 15% less script time and the markup is about 15% smaller.

  The markup changes in three ways that don't affect what's drawn:

  - Glyphs that aren't pending no longer get `style="opacity:1"`. Pending glyphs still get `opacity: 0.5`.
  - Translations in `transform` attributes are rounded to a thousandth of a pixel, so values like `translate(68.01599999999999, 0)` become `translate(68.016,0)`. Glyph scales aren't rounded.
  - `<line>` and `<rect>` elements no longer get a stray `type` attribute.

- Updated dependencies [c162c5f]
- Updated dependencies [274cb55]
- Updated dependencies [0f5b5d2]
- Updated dependencies [274cb55]
- Updated dependencies [71b9d02]
- Updated dependencies [71b9d02]
- Updated dependencies [71b9d02]
- Updated dependencies [71b9d02]
- Updated dependencies [71b9d02]
- Updated dependencies [71b9d02]
- Updated dependencies [47f0afb]
- Updated dependencies [47f0afb]
- Updated dependencies [47f0afb]
- Updated dependencies [47f0afb]
- Updated dependencies [47f0afb]
- Updated dependencies [47f0afb]
  - @math-blocks/opentype@0.1.0
  - @math-blocks/core@0.1.0
  - @math-blocks/semantic@0.2.0
  - @math-blocks/editor@0.1.0
  - @math-blocks/tex@0.2.0
  - @math-blocks/typesetter@0.1.0

## 0.0.17

### Patch Changes

- 9cf4308: `MathRenderer` and `MathEditor` now store each distinct glyph outline once per SVG, in a `<defs>` block, and draw every occurrence of a glyph with `<use>`. Glyphs render in the same place as before, but the markup is smaller when a glyph repeats. Code that reads the rendered SVG and expects one `<path>` per glyph needs to follow each `<use>` to its definition.
- 5a45037: Draw placeholders for characters the font can't draw, and add an `onMissingGlyph` prop to `MathRenderer` and `MathEditor`. It's called after rendering, once for each missing character, and again only when the set of missing characters changes, so it can safely set state. Rendering either component without a font in `FontDataContext` now fails with a message that says so.
- 5f91a64: Add `GlyphDefsProvider`. Every `MathRenderer` and `MathEditor` inside it shares one hidden `<svg>` of glyph definitions, so a page with lots of math stores each glyph's outline once instead of once per SVG. Without a provider, and when rendering on the server, SVGs keep their own `<defs>` as before. Also add `getStandaloneSvg`, which copies a rendered SVG with the definitions it uses inlined, for copying, downloading or drawing it as an image.
- Updated dependencies [737c673]
- Updated dependencies [bcbd9ca]
- Updated dependencies [7566931]
- Updated dependencies [2ea1981]
- Updated dependencies [5a45037]
- Updated dependencies [5a45037]
- Updated dependencies [feccdbb]
- Updated dependencies [dbeebb1]
- Updated dependencies [755afc9]
- Updated dependencies [5a45037]
  - @math-blocks/opentype@0.0.15
  - @math-blocks/typesetter@0.0.16

## 0.0.16

### Patch Changes

- 7d29fdc: Add `repository`, `bugs` and `homepage` to `package.json`, so npm links to the source and the issue tracker.
- Updated dependencies [7d29fdc]
- Updated dependencies [5422428]
- Updated dependencies [c9c0185]
  - @math-blocks/core@0.0.13
  - @math-blocks/editor@0.0.15
  - @math-blocks/opentype@0.0.14
  - @math-blocks/semantic@0.1.2
  - @math-blocks/tex@0.1.2
  - @math-blocks/typesetter@0.0.15

## 0.0.15

### Patch Changes

- Updated dependencies [295c78a]
- Updated dependencies [548281d]
- Updated dependencies [778d07d]
- Updated dependencies [0a9084e]
- Updated dependencies [a5e4ccc]
  - @math-blocks/opentype@0.0.13
  - @math-blocks/semantic@0.1.1
  - @math-blocks/typesetter@0.0.14
  - @math-blocks/editor@0.0.14
  - @math-blocks/tex@0.1.1

## 0.0.14

### Patch Changes

- Updated dependencies [7c4fdbe]
- Updated dependencies [7c4fdbe]
- Updated dependencies [7c4fdbe]
- Updated dependencies [cf4d1ba]
- Updated dependencies [0062515]
- Updated dependencies [0062515]
- Updated dependencies [2d0464c]
- Updated dependencies [0062515]
- Updated dependencies [7c4fdbe]
  - @math-blocks/editor@0.0.13
  - @math-blocks/semantic@0.1.0
  - @math-blocks/tex@0.1.0
  - @math-blocks/typesetter@0.0.13

## 0.0.13

### Patch Changes

- Updated dependencies [9315712]
  - @math-blocks/tex@0.0.13
