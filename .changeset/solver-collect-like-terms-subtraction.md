---
'@math-blocks/solver': minor
---

Collect like terms without rewriting subtraction as adding the inverse. A `CollectLikeTerms` step no longer has `SubtractionIsAddingInverse` or `AddingInverseIsSubtraction` substeps: `2x - x` goes `2x - 1x`, `(2 - 1)x`, `1x`, `x`. The new `WriteCoefficients` step kind writes the coefficients of like terms in front, e.g. `x -> 1x` and `x/3 -> 1/3 x`. Like terms that cancel go through `(1 - 1)x` and `0x` before the zero is dropped, instead of jumping straight to `0`.
