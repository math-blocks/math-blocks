---
'@math-blocks/solver': patch
---

Steps now say what they assume about their variables. A step that cancels a factor, such as `\frac{x}{x} -> 1`, divides powers, divides by a fraction, or multiplies by zero has `restrictions`, a list of `NotEquals` nodes such as `x \neq 0`: the points where its `before` is undefined but its `after` isn't. A parent step has the restrictions of all its substeps, so the step for a whole solution lists everything it assumed. Steps that keep the domain leave `restrictions` out.
