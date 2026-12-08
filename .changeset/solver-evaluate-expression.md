---
'@math-blocks/solver': patch
---

Add an `EvaluateExpression` problem to `solveProblem`, with `values` for the expression's variables, e.g. `8a - 1 + 0.5b` with `a = 1/4` and `b = 10`. Its solution starts with a new `StepKind.SubstituteValues` step that puts in the values, with a `StepKind.Substitute` substep for each variable when there's more than one, and then simplifies. The `Values` type is exported too.
