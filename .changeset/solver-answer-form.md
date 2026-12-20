---
'@math-blocks/solver': minor
---

Let each problem ask for an exact or an approximate answer, with a new `answerForm` option on `Problem`: `{ form: 'exact' }`, or `{ form: 'approximate' | 'both', precision }`, where `precision` is `{ decimalPlaces }` or `{ significantFigures }` and defaults to `DEFAULT_PRECISION`, 2 decimal places. An approximate answer comes from the exact one in a last step of the new kind `StepKind.Approximate`, e.g. `x = \sqrt{39}` -> `x \approx 6.24`, so every step before it keeps full precision. With `both`, the solution's `answer` is the exact answer and its new `approximateAnswer` is the rounded one.

This changes what existing callers get. A problem without `answerForm` now gets its answer approximated when the exact answer still has a trig function in it, such as `\frac{7}{\cos 2}`, and `SimplifyExpression` and `EvaluateExpression` return a solution with only that rounding step for such an expression that has nothing to simplify, instead of nothing. A `switch` over `StepKind` needs a case for `StepKind.Approximate`.
