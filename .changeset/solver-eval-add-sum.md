---
"@math-blocks/solver": patch
---

Fix the "evaluate addition" step on a sum that also has terms that aren't numbers, so `6 + 4 + x` becomes `x + 10` instead of `(x)(10)`.
