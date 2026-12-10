---
'@math-blocks/solver': patch
---

A "distribute division" step over a negative denominator now has substeps: divide each term, then take the negative out of each term's denominator. They use the new step kinds `DivideEachTerm`, `DividingTwoNegativesIsPositive` and `DividingPositiveByNegativeIsNegative`. The steps themselves, and their results, are the same as before.
