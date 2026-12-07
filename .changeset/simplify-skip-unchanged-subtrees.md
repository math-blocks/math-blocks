---
'@math-blocks/solver': patch
---

`simplify` is much faster on big expressions. Each step skips the parts of the expression where no rule applied in an earlier step, instead of searching the whole expression again. It takes the same steps as before: simplifying `(x+y)^2(x+y)^2(x+y)^2` with raised limits takes the same 287 steps in about 0.15 s instead of 2.5 s.
