---
'@math-blocks/solver': patch
---

`simplify` cancels repeated negation, so `--x` becomes `x` and `---9` becomes `-9`, in a new step of kind `StepKind.NegativeOfNegativeIsPositive`. Solving `x=--1` now gives `x=1`.
