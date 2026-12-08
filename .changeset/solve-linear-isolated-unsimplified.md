---
'@math-blocks/solver': patch
---

Solving a linear relation whose variable is already alone on one side now simplifies the other side, e.g. `x=\frac{12}{2}` solves to `x=6` and `b=(-4)(-1)` to `b=4`. It used to return the relation unchanged with no steps.
