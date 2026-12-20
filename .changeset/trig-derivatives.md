---
'@math-blocks/solver': patch
---

`solveProblem` differentiates the six trig and six inverse trig functions, alone or inside the sum, product, quotient and chain rules. Each function has its own `StepKind`, such as `StepKind.SinRule`, and a function of anything but the variable is a `chain-rule` step whose substeps are the function's rule and the inner derivative.
