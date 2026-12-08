---
'@math-blocks/solver': patch
---

Simplifying a product splits a negated product into its factors, so `(-2)(-0.5x)` simplifies to `x` instead of stopping at `2(0.5x)`, and a factor with two negatives, such as `--6`, counts as positive. This fixes solving a linear equation whose only variable term has a negative decimal coefficient, such as `-0.5x=2.5` or `2.5=2-0.5x`, which returned no solution.
