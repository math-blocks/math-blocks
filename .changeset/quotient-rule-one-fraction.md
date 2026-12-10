---
'@math-blocks/solver': patch
---

`solveProblem` no longer splits a derivative's fraction over a variable into a fraction per term, so the quotient rule's answer is one fraction with a simplified numerator: `\frac{x^2}{x-1}` now gives `\frac{x^2-2x}{(x-1)^2}` instead of three fractions over `(x-1)^2`. `simplify` now writes a power of a power with one exponent, as in `(x^2)^3 -> x^{2 \cdot 3} -> x^6`, with the new `StepKind.PowerOfPower`.
