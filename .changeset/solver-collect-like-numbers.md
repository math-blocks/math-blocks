---
'@math-blocks/solver': patch
---

When collecting like terms, add the numbers in their own `EvaluateAddition` step instead of grouping them with the variable terms. Collecting `2 - 2 + 7y/3` no longer has `FactorVariablePartOfLikeTerms` or `ComputeNewCoefficients` substeps, since there are no variable terms to factor.
