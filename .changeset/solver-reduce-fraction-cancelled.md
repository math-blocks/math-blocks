---
'@math-blocks/solver': minor
---

A `reduce fraction` step now lists the factors that cancel in `cancelled`, as pairs of node ids in its `before`: a factor of the numerator, then the same factor in the denominator. In `3x/3 -> x` it's the two `3`s. This includes the reduce step that adding fractions ends with, e.g. `3/3 -> 1`.

When the numbers in a fraction share a factor that isn't written out, the step has two substeps that show it being cancelled: `write the common factor` (`StepKind.WriteCommonFactor`, with the factor in `factor`) writes `6x/4` as `(2*3*x)/(2*2)`, and `cancel the common factors` (`StepKind.CancelCommonFactors`, with `cancelled`) takes it to `3x/2`. Whole numbers that divide evenly, like `4/2`, are reduced in one step as before.

This is a breaking change for code that switches over `StepKind` exhaustively, which now has to handle the two new kinds, and for code that builds `reduce fraction` steps, which now need `cancelled`.
