---
'@math-blocks/tex': minor
---

`Tex.parse` reads TeX written by MathJax, KaTeX, Wikipedia and other editors that used to fail to paste:

- **Spacing and style** such as `\,`, `\quad`, `\displaystyle` and `\limits` is skipped, since the editor does its own.
- **Fonts and text:** `\mathrm{d}`, `\mathbf{v}` and the like give their contents, and `\text{…}` gives its letters.
- **Fractions and binomials:** `\dfrac`, `\tfrac`, `a \over b`, and `\binom{n}{k}` and `{n \choose k}`, which become a column in parentheses.
- **Symbols:** `\partial`, `\nabla`, `\forall`, `\exists`, `\equiv`, `\exp`, `\langle`, `\rangle`, `\lfloor`, `\rfloor`, `\lceil` and `\rceil` are new in `macros`, and `\varepsilon`, `\varphi`, `\varnothing`, `\dots`, `\mid`, `\ell`, `\lvert` and similar are read as the nearest char the editor has. `\pmod{n}` gives `(mod n)` and `\overline{x}` a bar accent.
- **Delimiters:** `\left` and `\right` read named delimiters such as `\lvert`, `\langle` and `\lbrace`, and `.`. An unknown one is an error instead of letters.
- **Environments:** `cases`, `aligned`, `align*`, `gathered` and `array` become tables.
- **Any other command** gives the contents of its braced arguments, or its name as letters if it has none, so the rest of a paste still lands.

This is a breaking change for callers that relied on `Tex.parse` throwing `unknown command` to reject input: an unknown command now parses. An unknown delimiter after `\left`, which used to be read as a char followed by letters, now throws.

`Tex.print` prints a double bar as `\|`, and puts a space between a named delimiter such as `\langle` and a letter after it.
