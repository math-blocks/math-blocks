---
'@math-blocks/solver': minor
---

`simplify` rewrites subtracting a negative as adding, in a step of the new kind `StepKind.SubtractingNegativeIsAdding`. `x - -3` now simplifies to `x + 3` and `3k - -1` to `3k + 1`, where before there was no solution, and `5k + -2k - -1` simplifies to `3k + 1` instead of `3k - -1`. Expressions that already simplified get the new step first: `2 - -3` goes `2 + 3`, then `5`. A `switch` over every `StepKind` needs a case for the new kind.
