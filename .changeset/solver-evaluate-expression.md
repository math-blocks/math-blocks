---
'@math-blocks/solver': patch
---

Add `EvaluateExpression` and `ExpandExpression` problems to `solveProblem`.

- `EvaluateExpression` has `values` for the expression's variables, e.g. `8a - 1 + 0.5b` with `a = 1/4` and `b = 10`. Its solution starts with a new `StepKind.SubstituteValues` step that puts in the values, with a `StepKind.Substitute` substep for each variable when there's more than one, and then simplifies. A variable with a subscript, such as `c_1`, doesn't get the value of `c`. The `Values` type is exported too.
- `ExpandExpression` expands an expression, e.g. `(x + 2)(x + 3)` to `x^2 + 5x + 6`, by simplifying it.
