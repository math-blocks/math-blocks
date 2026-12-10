---
'@math-blocks/solver': patch
---

Differentiating applies the chain rule to a power of anything with the variable in it, not just to powers of Euler's number, so `(2x + 1)^3` and `(x^2 + 1)^5` can be differentiated. A `ChainRule` step writes `n·u′·u^(n−1)`, with the differentiation of `u` as its substep, and simplifying gives answers like `10x(x^2 + 1)^4`. The exponent still has to be a constant.
