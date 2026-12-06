---
'@math-blocks/tex': patch
---

`Tex.print` prints the standard LaTeX command for chars that have several names: `\in` instead of `\isin`, `\ni`, `\not\ni`, `\supset`, and `\mathbb{R}`, `\mathbb{N}` and so on instead of `\reals`, `\naturals`, `\H` and `\P`. `Tex.parse` now reads `\mathbb{…}` and `\not` before a relation, e.g. `\not\in` and `\not=`, and still reads every other name.
