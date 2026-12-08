---
'@math-blocks/grader': patch
---

`checkExpressionStep` takes the solver's own problem, so one problem object gives both the grader's check and the solver's solution. `ExpressionProblem` is now the solver's `EvaluateExpression`, `ExpandExpression` or `FactorPolynomial` problem, in place of `{ kind: 'evaluate' | 'expand' | 'factor' }`, and `answerForms` moves to a new `options` argument (`CheckExpressionStepOptions`).
