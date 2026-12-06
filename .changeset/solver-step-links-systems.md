---
'@math-blocks/solver': patch
---

Link the steps of factoring a quadratic, splitting a factored equation and substituting into a system's equations. Factoring gives each appearance of the variable its own ids, and reuses the terms it doesn't change from one step to the next, so they keep their ids. Splitting `(x + 2)(x + 3) = 0` links each factor to its own equation and gives each equation its own zero. A substitution links each appearance of the variable to the expression that replaces it.
