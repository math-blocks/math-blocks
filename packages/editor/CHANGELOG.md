# @math-blocks/editor

## 0.3.2

### Patch Changes

- 32b359b: `parse` reads `°`, and a superscript `∘` on its own, as degrees, so `30°` and `\sin 30°` parse to a `Quantity` node in degrees. `°` binds as tightly as an exponent, so `2x°` is `2·(x°)` and `-30°` is `-(30°)`. `print` prints a `Quantity` node back with a `°`.
- Updated dependencies
  - @math-blocks/semantic@0.4.2

## 0.3.1

### Patch Changes

- 404aa93: A click or drag that lands on a row where none of its children are, such as just inside a delimiter, puts the cursor at that end of the row. Before, the cursor went to an invalid spot and the delimited content disappeared until it moved.
- 9fdf136: Export the editing behaviour that editor components share, so `@math-blocks/react` and React Native can use the same code: `keyToAction(key, modifiers)` and `keyUpToAction(key)` map key presses to actions from plain values, `runCommand` and the `EditorCommand` type run the named commands that shortcuts use, `createEditorHandle` and `EditorHandleCore` give the platform-independent part of an editor's imperative handle, and `SelectionUtils.getSelectedRow` returns the nodes a selection covers.
- c485aa3: Add a `derivatives` option to `Editor.parse` that reads Leibniz's notation as derivatives: `dy/dx` and `d²y/dx²` become `Derivative` nodes, `∂z/∂x` and `∂²z/∂x∂y` become `PartialDerivative` nodes, and the operator `d/dx` applies to the parentheses after it, or else to the rest of the product. Without it, `d` is still a variable, and `∂` now throws "'∂' isn't supported yet" instead of "Unexpected character".
- b4f143a: `Editor.parse` takes two new options, so the caller can say what a letter means in the problem at hand:

  - `functions`: the letters that name functions, e.g. `['f', 'g']`. A listed letter followed by parentheses is a `Function` node, so `f(x) = x^2` defines `f`, and `f(x, y)` has two arguments. Any other letter followed by parentheses is still a product, so `a(x)` is `a·x`.
  - `constants`: `['e']` makes `e` Euler's number, an `E` node, as in `y = e^x`. Without it `e` is a variable, as in factoring `e^2 - 4`.

  Both default to none, so parsing is unchanged unless they're passed. `Editor.print` prints `Function` and `E` nodes instead of throwing.

- 17bc735: `Editor.print` prints `Derivative` and `PartialDerivative` nodes instead of throwing. The derivative of a function application uses primes, as in `f′(x)`; the derivative of a variable is a fraction, as in `dy/dx` or `∂z/∂x`; and the derivative of any other expression is `d/dx` or `∂/∂x` followed by the expression in parentheses. A minus sign in front of a derivative adds no parentheses.
- ad33d61: `isOperator` now includes the middle dot `·` (U+00B7) that typing `*` inserts, like `⋅` (`\cdot`) and `×` (`\times`). Typing `/` after a product written with `*`, such as `1*5`, takes only the factor after the last `·` as the numerator, and the typesetter puts the same space around `·` as around `⋅`.
- a0d0d04: `print` prints `\pm` and `\mp` signs (`UnaryPlusMinus` and `UnaryMinusPlus` nodes), such as `x = \pm 2`, instead of throwing. A negated root, such as `-\sqrt{7}`, is printed without parentheses.
- Updated dependencies
  - @math-blocks/semantic@0.4.1

## 0.3.0

### Minor Changes

- 3bddc0c: `\sum`, `\prod`, `\int` and `\lim` now insert a `limits` node, with the cursor in its lower limit, instead of a char. The typesetter draws a `limits` node the way TeX draws `\sum_{i=0}^{n}`: large with its limits above and below in display style, and with its limits beside it otherwise. Typing the ∑, ∏ or ∫ char also puts the cursor in the lower limit now.

  - To fill in the limits, type the lower limit, then press → to go to the upper limit and → again to leave the operator. ArrowUp and ArrowDown also move between them. `_` and `^` work as they do everywhere else.
  - ArrowUp and ArrowDown move between a `limits` node's limits, instead of throwing.
  - `util.isEqual` compares `limits` nodes, which it used to always call unequal.
  - Parsing `lim` with an empty lower limit fails with "'lim' needs a subscript of the form 'x→a'".

- be8304b: Add an `operatorName` node for function names, such as sin, ln and det, and its builder `builders.operatorName('sin')`. A `char` now always holds one character. `CharNode` includes the new `CharOperatorName` type, so code with an exhaustive `switch` over a node's `type` needs a case for `'operatorName'`.

  - Completing a macro whose value is its own name, such as `\sin`, inserts an operator name instead of a char holding the name. Symbol macros such as `\pi` still insert a char, and `\lim`, `\max` and `\min` still insert a `limits` node.
  - `parse` reads an operator name as a function name, even with `requireBackslash` set. A char that holds a whole name, as older trees have, still works the same way.
  - The cursor moves over an operator name in one step, and Backspace and Delete remove it whole.
  - `util.isLeaf` tells whether a node is a char or an operator name.

### Patch Changes

- 20d52d6: Pressing `/` after a large operator, such as ∑, ∏, ∫ or lim, now only takes what comes after the operator and its limits as the numerator. For example, `/` after `\sum_{i=0}^{\infty}1` makes `\sum_{i=0}^{\infty}\frac{1}{}` instead of putting the whole sum in the numerator. Right after the operator, `/` inserts an empty fraction.
- 1746565: Typing `/` no longer pulls `÷`, `∓`, the relations `∈`, `∉`, `∋`, `⊂`, `⊃`, `⊆`, `⊇`, `≈`, `≡` and `∼`, or the separators `,`, `;` and `:` into the numerator. `util.isOperator` now returns `true` for `÷`, `∓` and those relations. It doesn't for the separators, so the fraction action checks for them itself.
- 08f0c8b: `parse` supports `max` and `min`, which used to throw `'max' isn't supported yet`. They parse to the new semantic `Max` and `Min` nodes, whether they come from a `limits` node, a single char or letters typed one at a time:

  - a list of arguments: `\max(a, b, c)` and `\min(1, x)`. The parens bind tightly, so `\max(a, b)^2` is `(max(a, b))^2`.
  - a single argument, such as a set: `\max(S)` or `\max S`. Without parens the argument extends like a function's, so `\max S + 1` is `max(S) + 1`.
  - a subscript holding a condition, followed by an expression: `\max_{x \in S} f(x)` and `\min_{0 \le x \le 1} g(x)`. The expression extends like the argument of `\sum`, up to the next `+`, `-`, relation or comma.

  The `\max` and `\min` macros insert a `limits` node, like `\lim`, with the cursor in its lower limit, so a condition there is drawn below the name in display style. `parse` reads that lower limit as the condition, and an empty one as no condition.

  `\max` with no argument, `\max()`, `\max_{x}` with no expression, an empty subscript and a superscript on `max` throw. With `requireBackslash` set, typed `max` is still `m·a·x`.

- ca46da2: `print` no longer gives the `+` before a coloured term the term's colour, unless the term is negative, as in `+ −6`. A subtracted term's `−` still takes its colour, since it's the term's own sign.
- 7ed13a0: `Editor.print` prints an `Ellipsis` node instead of throwing. Like amsmath's `\dots`, it's centred dots (⋯) between binary operators and relations, as in `1 + 2 + ⋯ + n`, and low dots (…) anywhere else, as in the list `1, 2, …, n`. A minus sign in front of it, as in `1 − ⋯`, keeps the dots centred and adds no parentheses. `Tex.print` then prints them as `\cdots` and `\ldots`.
- f8eba9b: Add `spacing`, with the Unicode spacing code points a row can hold as chars, such as U+2009 thin space: `spacing.SPACE_WIDTHS` gives each fixed-width space's width in em, `spacing.NO_BREAK_SPACE` is U+00A0, and `spacing.isSpace` tells whether a char is one of them. `parse` still skips them, since spacing doesn't change the meaning of the math.
- 2339691: `Editor.parse` reads sums and products without full limits instead of throwing: `\sum x` has no bounds, `\sum_i a_i` has only a bound variable, and any other lower limit without an upper one, such as `\sum_{x \in S} x` or `\sum_{i<j}`, is a condition. That includes `\sum_{i=1} i`, whose condition is `i = 1`. An upper limit still needs a lower limit of the form `i=…`.
- Updated dependencies
  - @math-blocks/semantic@0.4.0

## 0.2.0

### Minor Changes

- 4aba637: `parse` supports the hyperbolic functions `sinh`, `cosh`, `tanh`, `coth`, `sech` and `csch` and their inverses `arcsinh`, `arccosh`, `arctanh`, `arccoth`, `arcsech` and `arccsch`, whether they come from a single char, such as the one `Tex.parse` creates for `\sinh`, or are typed one letter at a time. `\sinh^{-1} x` is `arcsinh(x)`, like `\sin^{-1} x` is `arcsin(x)`.

  Breaking: because the longest name wins, typed `sinhx` is now `sinh(x)` rather than `sin(h·x)`, and likewise `cosh`, `tanh`, `coth`, `sech` and `csch`. Put a space after the name, as in `sin hx`, to get the old reading. `\sinh x` used to throw `'sinh' isn't supported yet`.

- fee5f77: `parse` handles many more symbols, and names the ones it doesn't support yet.

  - New nodes: `∞` (`Infinity`), `∅` (`EmptySet`), `ℕ ℤ ℚ ℝ ℂ` (the number sets), `∈ ∉` (`In`, `NotIn`), `∋ ∌` (`In`, `NotIn` with the arguments swapped), `⊆ ⊂ ⊇ ⊃` (`Subset`, `ProperSubset`, `Superset`, `ProperSuperset`), `∪ ∩` (`Union`, `Intersection`), `…` and `⋯` (`Ellipsis`), `∓` (`MinusPlus`, `UnaryMinusPlus`), sums and products with limits (`Sum`, `Product`), `lim` with a subscript such as `x→0` (`Limit`), `mod` (`Mod`) and `det` (`Determinant`).
  - Sums and products are recognized whether the operator is `∑`/`∏`, which `Tex.parse` and the editor create, or the Greek capitals `Σ`/`Π`, and whether the limits are in a limits node or a subsup that follows the operator.
  - Breaking: `a ± b` now parses to a `PlusMinus` node instead of an `Add` node that dropped the `±`. In a chain with `+` or `-`, such as `a + b ± c`, the operand after the `±` is wrapped in `UnaryPlusMinus`.
  - Breaking: brackets and braces, e.g. `\left[a\right]` or a `[…]` delimited node from the editor, now throw `'[' isn't supported yet` instead of parsing as parentheses.
  - Symbols that are valid math but have no semantic node yet throw `'…' isn't supported yet` instead of `Unexpected character '…'`: arrows, `ℍ`, `ℙ`, integrals, `/` (with a hint to use a fraction), `!`, `'`, `%`, `:`, `;`, brackets, braces, `≈`, `⊥`, `∥` and `∘`. Named functions such as `max` throw `'max' isn't supported yet` instead of `Unsupported function 'max'`, and accents throw `'\vec' isn't supported yet`. Other unknown chars still throw `Unexpected character '…' (U+…)`.

- 354b145: Rename `SelectionUtils.makeSelection2` to `SelectionUtils.makeRangeSelection`, and add `SelectionUtils.selectAll(row)`, which selects everything in a row.
- 2878dfb: Fix inserting a matrix deleting the node after the cursor. `SelectionUtils.replaceSelection` now treats the end of the selection as exclusive, like the rest of the editor: a collapsed selection inserts the new node at the cursor instead of replacing the node after it, and a range replaces only the selected nodes.
- c38c6e0: `parse` lexes chars with a table-driven scanner instead of a regex, which fixes several lexing bugs and recognizes every function name typed one letter at a time.

  - New: `parse(input, options?)` takes an optional `ParseOptions` object, and the `ParseOptions` type is exported. With `requireBackslash: true`, only a char that holds a whole name, such as the one `Tex.parse` creates for `\sin`, is a function or operator, and letters typed one at a time are always single-letter identifiers.
  - Breaking: by default, every function or operator name the parser knows is recognized when it's typed one letter at a time, not just `sin`, `cos` and `tan`: `cot`, `sec`, `csc`, `arcsin` and the other inverse trig functions, `ln`, `log`, `det`, `mod` and `lim`. The longest name wins and names are case-sensitive, so `arcsinx` is `arcsin(x)` and `SINx` is `S·I·N·x`. Typed `lnx` used to be `l·n·x`.
  - Breaking: names without a semantic node yet throw `'max' isn't supported yet` when typed one letter at a time, as they already did for `\max`: `arg`, `min`, `max`, `lcm`, `gcd`, `limsup`, `liminf`, `span`, `rank`, `null`, `adj`, `proj`, `ker` and `dim`. Pass `requireBackslash: true` to lex them as single letters instead.
  - Breaking: capital Greek letters such as `Σ` or `Γ`, and other chars that only matched because the regex ignored case (`µ`, `ϑ`, `ϕ`, `ϖ`, `ϰ`, `ϱ`, `ϵ`, `ϐ`), throw `Unexpected character` instead of becoming identifiers. `Σ` and `Π` are still accepted as the operator of a limits node.
  - Fix: a number with a second decimal point, such as `1.2.3`, throws `'1.2.3' has more than one decimal point` instead of lexing as `1.2` followed by `.3`.
  - Fix: `1...` lexes as `1` followed by an ellipsis instead of throwing on the leftover `..`.

- d72f506: Breaking: the package only ships ES modules, and its `package.json` sets `"type": "module"`. The CommonJS build and the `require` condition in `exports` are gone. `dist/index.js` and `dist/index.d.ts` are now the ES module build and its types; the separate `dist/index.mjs` and `dist/index.d.mts` files are gone. Import the package with `import`, or with `require` on Node 20.19 or later, where `require` can load ES modules.
- 06758bc: Parse ASCII `-` as subtraction and negation instead of dropping it.

  - `@math-blocks/tex`: `parse` now emits the minus sign `−` (U+2212) for `-`, matching what the editor uses everywhere else. Callers that looked for a `-` char in the returned tree will now see `−`.
  - `@math-blocks/editor`: `parse` lexes both `-` and `−` as minus, and lexes `×` and `⋅` as multiplication. It now throws `Unexpected character '…'` on a char it doesn't recognize instead of silently dropping it, so input such as `a?b` or `1/2` that used to parse to a wrong tree now throws. Whitespace between tokens is still ignored.

- 0b6402e: Support the TeX that math input fields produce.

  - `@math-blocks/tex`: `parse` supports `\div` and `\ne`, turns bare `(…)` and `|…|` into delimited nodes (the same node `\left(…\right)` produces; an unmatched delimiter stays a plain char), reads `x^-2` as `x^{-2}`, ignores trailing whitespace, and throws on a missing subscript or superscript instead of returning a char with no value.
  - `@math-blocks/editor`: `parse` handles `÷` (left associative, same precedence as `×`), `≠`, `π` (as a `Pi` node), greek letters as identifiers, `sin`, `cos`, `tan`, `cot`, `sec`, `csc`, the `arc` functions, `ln` and `log` (with an optional base) as function nodes, `\sin^{-1} x` as `arcsin(x)`, and `|…|` as `AbsoluteValue`. Exponents are now right associative (`x^y^z` is `x^(y^z)`), and empty input throws `Empty input`. Chains of the same relation, e.g. `2x=5=100`, are documented as a single n-ary node.

### Patch Changes

- 05ae668: Backspace on a selection whose ends are in different rows, e.g. from inside a fraction to outside it, deletes the selected nodes. It used to delete the wrong ones, or nothing.
- e97146e: New `Delete` action: deletes forward, like the Delete key ([#950](https://github.com/math-blocks/math-blocks/issues/950)). It deletes the selection or the char after the cursor. Before another node, such as a fraction, it moves into it, the way `Backspace` moves into the node before the cursor. At the end of a part of a node, such as a numerator, it removes the node and keeps the contents of its parts, the way `Backspace` does at the start of one.
- b52755d: `Fraction` with nothing before the cursor to take as the numerator, such as at the start of a row or right after `=`, now inserts an empty fraction and puts the cursor in its numerator ([#950](https://github.com/math-blocks/math-blocks/issues/950)). It used to do nothing.
- 41bb9a4: Add an `InsertRow` action, which inserts a row's nodes at the cursor or in place of the selection, e.g. for a paste.
- 5e3fbdf: New options on three editor actions, for the redesigned `MathKeypad`:

  - `InsertMatrix` takes optional `rows` and `columns`, e.g. `{type: 'InsertMatrix', delimiters: 'brackets', rows: 3, columns: 3}`. It still inserts a 2×2 identity matrix when they're left out.
  - `Root` takes `index: true` to insert an nth root with an empty index, and puts the cursor in the index. A selection becomes the radicand.
  - `Color` takes `color: null` to remove the color from the selection, leaving other styles, such as cancel, as they are.

- 154cf95: Fix completing a pending paren when the delimited isn't the first (for a pending left paren) or last (for a pending right paren) node in its row. Nodes beside it were dropped or duplicated, and the cursor ended up in the wrong place.
- 412f655: New `SetSelection` action: sets the selection, or the cursor, to a given `Selection` ([#950](https://github.com/math-blocks/math-blocks/issues/950)). It returns the same state when either end isn't an offset within a row.
- 19e59c2: New reducer actions for keyboard shortcuts and other ways to drive the editor, such as an on-screen keypad:

  - `MoveToStart` and `MoveToEnd` move the cursor to the start or end of the row it's in (`scope: 'row'`), such as a numerator or an exponent, or of the top-level row, which holds everything in the editor (`scope: 'top'`).
  - `MoveByRow` moves by row, the way moving by word works in a text field: to the start (`direction: 'backward'`) or end (`'forward'`) of the current row or, when the cursor is already there, into the previous or next row and to its start or end. Pressed repeatedly, it visits each row in turn.
  - `ExitRow` moves the cursor out of the row it's in, to just after (`direction: 'forward'`) or just before (`direction: 'backward'`) the node that contains it. In the top-level row it returns the same state.
  - `SelectAll` selects everything.
  - `ArrowLeft`, `ArrowRight`, `MoveToStart`, `MoveToEnd` and `MoveByRow` take an optional `extend: true`, which moves the selection's focus and keeps its anchor without having to send `StartSelecting` first.

  New `HistoryUtils` (`create`, `push`, `undo`, `redo`, `canUndo`, `canRedo`) and `History` type for keeping an undo history of editor states. Cursor and selection changes update the present state instead of adding an undo step, so undo restores the cursor to where it was before the edit. The `MoveScope` type is exported too.

- c22faa8: Add `PathUtils.spliceRowAtPath`, which replaces a range of children in the row at a path, and use it in the reducers
- 4037cd2: New `textToActions(text)`: the actions that insert `text` at the cursor, the way typing it would, and `charToAction(char)` for a single character ([#950](https://github.com/math-blocks/math-blocks/issues/950)). `-` becomes a minus sign, `*` a centered dot and brackets `Parens` actions. `\` starts a command and whitespace becomes a `Space` action, which finishes it, so `\pm ` inserts ± with the macros `MathEditor` uses. `/`, `^` and `_` are inserted as they are.
- fee5f77: The string helpers in `util` (`row`, `frac`, `sqrt`, `root`, `sup`, `sub` and `subsup`) make one char per code point instead of per UTF-16 code unit, so a character outside the BMP, such as `𝑥` (U+1D465), becomes a single char rather than two broken surrogate chars.
- 86aca5f: Fix printing semantic trees to TeX with `Tex.print(Editor.print(node))`.

  - `@math-blocks/tex`: `print` puts a space between a command name and a letter that follows it, so `x>y` prints as `x\gt y` instead of `x\gty` and `2πr` as `2\pi r`.
  - `@math-blocks/editor`: `print` handles `Pi`, `Root` (`\sqrt{…}` and `\sqrt[n]{…}`), `AbsoluteValue` (`\left|…\right|`) and `NotEquals` nodes instead of throwing.

- Updated dependencies [d72f506]
- Updated dependencies [d72f506]
- Updated dependencies [d72f506]
- Updated dependencies [f933327]
- Updated dependencies [4aba637]
  - @math-blocks/core@0.2.0
  - @math-blocks/parser@0.2.0
  - @math-blocks/semantic@0.3.0

## 0.1.1

### Patch Changes

- cc25bba: Lint fixes from `prefer-nullish-coalescing`: the `subsup` reducer and the token builders use `??` instead of `||` for object fallbacks. No change in behavior.

## 0.1.0

### Minor Changes

- 71b9d02: Build with tsdown instead of Rollup. The package now ships an ES module build (`dist/index.mjs`, typed by `dist/index.d.mts`) alongside the CommonJS build (`dist/index.js`, typed by `dist/index.d.ts`), and adds an `exports` map in `package.json` that picks the right one for `import` and `require`.

  Breaking: the `exports` map only allows importing the package root (and `package.json`). Deep imports into `dist`, such as `@math-blocks/editor/dist/index.js`, no longer resolve. Declaration files for internal modules, tests and stories are no longer published; `dist/index.d.ts` and `dist/index.d.mts` hold the whole public API.

### Patch Changes

- 47f0afb: Lint fixes from oxlint's type-aware rules in the `frac` and vertical-movement reducers (an optional chain and an explicit `default` case). No change in behavior.
- Updated dependencies [274cb55]
- Updated dependencies [274cb55]
- Updated dependencies [71b9d02]
- Updated dependencies [71b9d02]
- Updated dependencies [71b9d02]
- Updated dependencies [47f0afb]
- Updated dependencies [47f0afb]
  - @math-blocks/core@0.1.0
  - @math-blocks/semantic@0.2.0
  - @math-blocks/parser@0.1.0

## 0.0.15

### Patch Changes

- 7d29fdc: Add `repository`, `bugs` and `homepage` to `package.json`, so npm links to the source and the issue tracker.
- Updated dependencies [7d29fdc]
- Updated dependencies [5422428]
- Updated dependencies [c9c0185]
  - @math-blocks/core@0.0.13
  - @math-blocks/parser@0.0.15
  - @math-blocks/semantic@0.1.2

## 0.0.14

### Patch Changes

- Updated dependencies [548281d]
- Updated dependencies [778d07d]
- Updated dependencies [0a9084e]
- Updated dependencies [a5e4ccc]
- Updated dependencies [4035999]
  - @math-blocks/semantic@0.1.1
  - @math-blocks/parser@0.0.14

## 0.0.13

### Patch Changes

- 7c4fdbe: Update isEqual to handle comparing tables
- 7c4fdbe: Parse matrices
- 0062515: Make the 'style' property mutable
- 2d0464c: Remove dependency on @math-blocks/testing
- 0062515: Update 'print' function to copy color from semantic nodes
- Updated dependencies [7c4fdbe]
- Updated dependencies [0062515]
  - @math-blocks/semantic@0.1.0
  - @math-blocks/parser@0.0.13
