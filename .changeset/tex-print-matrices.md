---
'@math-blocks/tex': patch
---

`print` prints matrices (`table` nodes) as matrix environments, picked by their delimiters: `matrix` (none), `pmatrix` (`(` `)`), `bmatrix` (`[` `]`), `Bmatrix` (`{` `}`), `vmatrix` (`|` `|`) and `Vmatrix` (`‖` `‖`). It used to print nothing for them.

`parse` reads all six environments back to the same matrix. It also reads matrices with one row, and a `\\` after the last row, and it no longer swaps the row and column counts of a matrix that isn't square.

`print` writes a double bar after `\left` or `\right` as `\|`, and `parse` reads `\left\{`, `\right\}` and `\left\|`, so delimited braces and double bars print and parse back.
