---
"@math-blocks/solver": patch
---

`SimplifyExpression` now fully expands products of polynomials. A product of a sum and two or more other factors, such as `2x(2x - 5)`, is distributed, so `(2x + 5)(2x - 5)` simplifies to `4x^2 - 25` instead of stopping at `2x(2x - 5) + 10x - 25`. A product of three or more factors with two or more sums, such as `6(x + 2)(x - 5)` or `(x + 1)(x + 2)(x + 3)`, has its sums multiplied together a pair at a time, where before it got no solution.
