# @math-blocks/tex

## 0.5.0

### Minor Changes

- 32b359b: `parse` reads `^\circ` and `^{\circ}` with no subscript as the degree sign `°`, rather than as a superscript `∘`, and reads the `\degree` command as `°`. `print` prints `°` as `^{\circ}`.

### Patch Changes

- Updated dependencies
  - @math-blocks/editor@0.3.2

## 0.4.1

### Patch Changes

- f4764d2: `parse` puts the contents of a brace group into the row around it, so `parse('{-3z-z}')` gives the same row as `parse('-3z-z')` instead of a row nested in a row. The editor can't edit a nested row, so clicking such math in `MathEditor` or `MathInput` hid all of it. A command whose result is several nodes, such as `\textcolor{red}{ab}` or `\mathbb{RC}`, is spliced into the row the same way.
- 9fdf136: Export `operators`, the macros that stand for themselves (such as `sin` and `lim`), for the typesetter context, and the TeX side of copying and pasting: `selectionToTeX(row, selection)` and `rowFromClipboard(text)`, which reads pasted TeX and drops delimiters such as `$…# @math-blocks/tex.
- Updated dependencies
  - @math-blocks/editor@0.3.1

## 0.4.0

### Minor Changes

- 3bddc0c: `parse` turns `\sum`, `\prod`, `\int` and `\lim`, and the `_` and `^` after them, into a `limits` node, the node the editor inserts for them, instead of a char followed by a `subsup` node. The limits can come in either order. `print` prints a `limits` node whose operator is `lim` as `\lim`, and leaves out empty limits, so `\sum` with no limits prints as `\sum` rather than `\sum_{}^{}`.
- be8304b: `parse` makes an `operatorName` node for a function name, such as `\sin`, and for `\operatorname{…}` around letters, instead of a char holding the name. `\operatorname` with a name that has no macro, such as `\operatorname{foo}`, is now an operator name too, where it used to be its letters. `print` prints an operator name as its command, such as `\sin`, or with `\operatorname` for a name that LaTeX has no command for.
- ecfc9dc: `Tex.parse` reads TeX written by MathJax, KaTeX, Wikipedia and other editors that used to fail to paste:

  - **Spacing and style** such as `\,`, `\quad`, `\displaystyle` and `\limits` is skipped, since the editor does its own.
  - **Fonts and text:** `\mathrm{d}`, `\mathbf{v}` and the like give their contents, and `\text{…}` gives its letters.
  - **Fractions and binomials:** `\dfrac`, `\tfrac`, `a \over b`, and `\binom{n}{k}` and `{n \choose k}`, which become a column in parentheses.
  - **Symbols:** `\partial`, `\nabla`, `\forall`, `\exists`, `\equiv`, `\exp`, `\langle`, `\rangle`, `\lfloor`, `\rfloor`, `\lceil` and `\rceil` are new in `macros`, and `\varepsilon`, `\varphi`, `\varnothing`, `\dots`, `\mid`, `\ell`, `\lvert` and similar are read as the nearest char the editor has. `\pmod{n}` gives `(mod n)` and `\overline{x}` a bar accent.
  - **Delimiters:** `\left` and `\right` read named delimiters such as `\lvert`, `\langle` and `\lbrace`, and `.`. An unknown one is an error instead of letters.
  - **Environments:** `cases`, `aligned`, `align*`, `gathered` and `array` become tables.
  - **Any other command** gives the contents of its braced arguments, or its name as letters if it has none, so the rest of a paste still lands.

  This is a breaking change for callers that relied on `Tex.parse` throwing `unknown command` to reject input: an unknown command now parses. An unknown delimiter after `\left`, which used to be read as a char followed by letters, now throws.

  `Tex.print` prints a double bar as `\|`, and puts a space between a named delimiter such as `\langle` and a letter after it.

- 4763443: `parse` reads TeX's spacing commands as the Unicode space of the same width instead of dropping them, so a space in pasted TeX, such as the one in `\int f(x)\,dx`, is kept, and `print` gives it back:

  - `\,` and `\thinspace` are U+2009 thin space, `\:`, `\>` and `\medspace` are U+205F medium mathematical space, `\enspace` is U+2002 en space, `\quad` is U+2003 em space, `\qquad` is two em spaces, and `~` and `\ ` are U+00A0 no-break space.
  - `\;` and `\thickspace` (5/18 em) have no code point of the same width, so they're read as U+2005 four-per-em space (1/4 em), the closest, which `print` now prints as `\;`.
  - `\hspace{…em}` is the space of that width, if there is one, and is left out otherwise.
  - `\!`, a negative space, is still left out.

  A space is an argument, as it is in TeX, so `\sqrt\, x` is now the root of a thin space followed by x.

### Patch Changes

- b608e9b: `parse` keeps the colour from an earlier `\color` when a later one is in a model it can't convert, such as `\color[cmyk]{0,1,1,0}`, instead of dropping the colour from there on.
- 9eb8b2b: `Tex.print` keeps colours and cancel strikes: a run of chars with the same colour prints as one `\textcolor{red}{…}` group, and a run with the same cancel id as one `\cancel{…}`. `Tex.parse` reads `\textcolor`, `\color` (with an argument, or colouring the rest of its group), `\textcolor[HTML]{…}`, `[RGB]`, `[rgb]` and `[gray]` (a colour in another model is left out), and `\cancel` back into the chars' style, so copying and pasting math keeps both. `\bcancel` and `\xcancel` are read as `\cancel`, since the editor draws only one kind of strike.
- ab544d0: `Tex.print` escapes `&`, `%`, `#` and `# @math-blocks/tex as `\&`, `\%`, `\#`and`\# @math-blocks/tex, and `Tex.parse` reads them back as the chars. A matrix cell containing `&` no longer pastes back as extra columns.
- 08f0c8b: `parse` reads `\max` and `\min` as a `limits` node around the letters of the name, the way it reads `\lim`, so `\max_{x \in S}` puts the condition in the lower limit and the typesetter draws it below the name in display style. `print` prints that node back as `\max_{x \in S}`.
- 9a2d41a: `Tex.parse` reads a character outside the BMP, such as the math italic 𝑥 that Word and Google Docs copy, as one char instead of splitting it into two broken ones.
- a1335d4: `print` prints matrices (`table` nodes) as matrix environments, picked by their delimiters: `matrix` (none), `pmatrix` (`(` `)`), `bmatrix` (`[` `]`), `Bmatrix` (`{` `}`), `vmatrix` (`|` `|`) and `Vmatrix` (`‖` `‖`). It used to print nothing for them.

  `parse` reads all six environments back to the same matrix. It also reads matrices with one row, and a `\\` after the last row, and it no longer swaps the row and column counts of a matrix that isn't square.

  `print` writes a double bar after `\left` or `\right` as `\|`, and `parse` reads `\left\{`, `\right\}` and `\left\|`, so delimited braces and double bars print and parse back.

- 5cfb089: `Tex.print` prints function names that aren't standard LaTeX commands, such as `rank`, `lcm`, `null`, `sech` and `arcsinh`, as `\operatorname{rank}` and so on, which LaTeX, MathJax and KaTeX all read. `Tex.parse` reads `\operatorname{…}` back into the same char, and a name it doesn't know into its letters.
- f8eba9b: `print` prints Unicode spacing chars as TeX: U+2009 as `\,`, U+205F as `\:`, U+2002 as `\enspace`, U+2003 as `\quad`, U+00A0 as `~`, and the others as `\hspace` with their width in em.
- 42d4f09: `Tex.print` prints the standard LaTeX command for chars that have several names: `\in` instead of `\isin`, `\ni`, `\not\ni`, `\supset`, and `\mathbb{R}`, `\mathbb{N}` and so on instead of `\reals`, `\naturals`, `\H` and `\P`. `Tex.parse` now reads `\mathbb{…}` and `\not` before a relation, e.g. `\not\in` and `\not=`, and still reads every other name.
- 1ee5d1a: `Tex.print` prints a command that's still being typed in `MathEditor` with its backslash, e.g. `x=-b\pm` instead of `x=-bpm`. A command whose name is still empty prints nothing.
- ed40f33: `Tex.print` prints uppercase Greek letters as `\Gamma`, `\Delta` and so on instead of as Unicode characters. Greek letters that look like Latin ones, such as Α and ο, have no LaTeX command and are still printed as they are.
- b1f1479: A root whose index contains `]` now round-trips: `Tex.print` puts such an index in braces, `\sqrt[{]}]{x}`, and `Tex.parse` reads a braced index as its contents.
- Updated dependencies
  - @math-blocks/editor@0.3.0

## 0.3.0

### Minor Changes

- d72f506: Breaking: the package only ships ES modules, and its `package.json` sets `"type": "module"`. The CommonJS build and the `require` condition in `exports` are gone. `dist/index.js` and `dist/index.d.ts` are now the ES module build and its types; the separate `dist/index.mjs` and `dist/index.d.mts` files are gone. Import the package with `import`, or with `require` on Node 20.19 or later, where `require` can load ES modules.
- 06758bc: Parse ASCII `-` as subtraction and negation instead of dropping it.

  - `@math-blocks/tex`: `parse` now emits the minus sign `−` (U+2212) for `-`, matching what the editor uses everywhere else. Callers that looked for a `-` char in the returned tree will now see `−`.
  - `@math-blocks/editor`: `parse` lexes both `-` and `−` as minus, and lexes `×` and `⋅` as multiplication. It now throws `Unexpected character '…'` on a char it doesn't recognize instead of silently dropping it, so input such as `a?b` or `1/2` that used to parse to a wrong tree now throws. Whitespace between tokens is still ignored.

- 0b6402e: Support the TeX that math input fields produce.

  - `@math-blocks/tex`: `parse` supports `\div` and `\ne`, turns bare `(…)` and `|…|` into delimited nodes (the same node `\left(…\right)` produces; an unmatched delimiter stays a plain char), reads `x^-2` as `x^{-2}`, ignores trailing whitespace, and throws on a missing subscript or superscript instead of returning a char with no value.
  - `@math-blocks/editor`: `parse` handles `÷` (left associative, same precedence as `×`), `≠`, `π` (as a `Pi` node), greek letters as identifiers, `sin`, `cos`, `tan`, `cot`, `sec`, `csc`, the `arc` functions, `ln` and `log` (with an optional base) as function nodes, `\sin^{-1} x` as `arcsin(x)`, and `|…|` as `AbsoluteValue`. Exponents are now right associative (`x^y^z` is `x^(y^z)`), and empty input throws `Empty input`. Chains of the same relation, e.g. `2x=5=100`, are documented as a single n-ary node.

### Patch Changes

- 4aba637: `parse` and `print` support the hyperbolic functions `\sinh`, `\cosh`, `\tanh` and `\coth`, the common non-standard `\sech` and `\csch`, and the inverses `\arcsinh`, `\arccosh`, `\arctanh`, `\arccoth`, `\arcsech` and `\arccsch`. They used to throw `unknown command`.
- fee5f77: `parse` supports `\cup`, `\cap`, `\emptyset`, `\ldots`, `\cdots`, `\to`, `\approx`, `\perp`, `\parallel`, `\circ`, and the literal braces `\{` and `\}`, which used to throw `unknown command`. `print` prints `{` and `}` chars as `\{` and `\}`.
- 86aca5f: Fix printing semantic trees to TeX with `Tex.print(Editor.print(node))`.

  - `@math-blocks/tex`: `print` puts a space between a command name and a letter that follows it, so `x>y` prints as `x\gt y` instead of `x\gty` and `2πr` as `2\pi r`.
  - `@math-blocks/editor`: `print` handles `Pi`, `Root` (`\sqrt{…}` and `\sqrt[n]{…}`), `AbsoluteValue` (`\left|…\right|`) and `NotEquals` nodes instead of throwing.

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
- Updated dependencies [06758bc]
- Updated dependencies [0b6402e]
- Updated dependencies [86aca5f]
  - @math-blocks/editor@0.2.0
  - @math-blocks/core@0.2.0

## 0.2.1

### Patch Changes

- Updated dependencies [cc25bba]
  - @math-blocks/editor@0.1.1

## 0.2.0

### Minor Changes

- 71b9d02: Build with tsdown instead of Rollup. The package now ships an ES module build (`dist/index.mjs`, typed by `dist/index.d.mts`) alongside the CommonJS build (`dist/index.js`, typed by `dist/index.d.ts`), and adds an `exports` map in `package.json` that picks the right one for `import` and `require`.

  Breaking: the `exports` map only allows importing the package root (and `package.json`). Deep imports into `dist`, such as `@math-blocks/tex/dist/index.js`, no longer resolve. Declaration files for internal modules, tests and stories are no longer published; `dist/index.d.ts` and `dist/index.d.mts` hold the whole public API.

### Patch Changes

- 47f0afb: Lint fix from oxlint's type-aware rules: `print` no longer wraps a macro's output in an unneeded template literal. No change in behavior.
- Updated dependencies [274cb55]
- Updated dependencies [71b9d02]
- Updated dependencies [71b9d02]
- Updated dependencies [47f0afb]
- Updated dependencies [47f0afb]
  - @math-blocks/core@0.1.0
  - @math-blocks/editor@0.1.0

## 0.1.2

### Patch Changes

- 7d29fdc: Add `repository`, `bugs` and `homepage` to `package.json`, so npm links to the source and the issue tracker.
- Updated dependencies [7d29fdc]
  - @math-blocks/core@0.0.13
  - @math-blocks/editor@0.0.15

## 0.1.1

### Patch Changes

- @math-blocks/editor@0.0.14

## 0.1.0

### Minor Changes

- cf4d1ba: Export 'parse' function instead of 'Parser' class

### Patch Changes

- 7c4fdbe: Parse and print matrices
- Updated dependencies [7c4fdbe]
- Updated dependencies [7c4fdbe]
- Updated dependencies [0062515]
- Updated dependencies [2d0464c]
- Updated dependencies [0062515]
  - @math-blocks/editor@0.0.13

## 0.0.13

### Patch Changes

- 9315712: Add 'print' function to convert an editor AST to a TeX string
