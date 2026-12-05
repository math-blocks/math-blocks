---
'@math-blocks/solver': minor
---

The `Factor` problem type is renamed to `FactorPolynomial`, to leave room for factoring things other than polynomials. Pass `{ type: 'FactorPolynomial', expression }` to `solveProblem` instead of `{ type: 'Factor', expression }`.
