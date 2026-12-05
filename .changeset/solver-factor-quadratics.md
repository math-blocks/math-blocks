---
'@math-blocks/solver': patch
---

Factoring a quadratic (`solveProblem` with a `Factor` problem) now gives fully factored, integer answers:

- Non-monic trinomials factor with the ac method, taking the greatest common factor out of each group, e.g. `6x^2+5x+1` becomes `(2x+1)(3x+1)` instead of `(6x+2)(x+0.5)`.
- A common factor of all the terms is taken out first, in its own `'factor out greatest common factor'` step, e.g. `2x^2+10x+12` becomes `2(x+2)(x+3)`.
- A difference of squares factors, e.g. `4x^2-9` becomes `(2x+3)(2x-3)`, under a `'factor difference of squares'` step. If the difference left over is a difference of squares too, it's factored again, e.g. `x^4-16` becomes `(x^2+4)(x+2)(x-2)`.
- A factor of a trinomial that's a difference of squares is factored too, in a nested `'factor difference of squares'` step for each factor, e.g. `x^4-5x^2+4` becomes `(x+2)(x-2)(x+1)(x-1)`.
- When there are other steps beside them, the steps of the ac method are grouped in a `'factor trinomial'` step.
- A trinomial that doesn't factor over the integers, such as `x^2+x-1`, gives no step instead of throwing `Parameters must be integer`.
- So does a polynomial with a coefficient that isn't an integer.

Solving a quadratic (`SolveQuadraticEquation`) skips the constant factor that factoring can now leave in front.
