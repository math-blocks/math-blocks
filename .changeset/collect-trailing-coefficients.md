---
'@math-blocks/solver': patch
---

Collecting like terms reads every number in a term as part of its coefficient, wherever it's written, so `x · 6 - 2x` simplifies to `4x` instead of `-x`, and `8 · 1/9 · x` has the coefficient `8/9` instead of `8`. A power of a number, such as `7^3` in `x · 7^3`, is left in the term until it's been evaluated.
