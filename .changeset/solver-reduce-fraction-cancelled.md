---
'@math-blocks/solver': patch
---

A `reduce fraction` step now lists the factors that cancel in `cancelled`, as pairs of node ids in its `before`: a factor of the numerator, then the same factor in the denominator. In `3x/3 -> x` it's the two `3`s. This includes the reduce step that adding fractions ends with, e.g. `3/3 -> 1`.
