---
'@math-blocks/solver': patch
---

Show substeps when adding fractions. Adding numbers where one is a fraction, whether on their own (`EvaluateAddition`) or as the coefficients of like terms (`ComputeNewCoefficients`), now has substeps: the new `WriteWithCommonDenominator` step writes each term over the common denominator, the new `AddNumerators` step adds the numerators, and a `ReduceFraction` step follows if the sum isn't in lowest terms. For example, `1/3 + 2 -> 1/3 + 6/3 -> 7/3`.
