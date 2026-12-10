---
'@math-blocks/grader': patch
---

`checkStep` checks steps on equations with the variable in a denominator, such as `1/x + 1 = 2 → 1 + x = 2x`, instead of returning `'unknown'`. It compares their solutions after leaving out the values that make a denominator zero, so `x/x = 1 → x = x` is not equivalent, and neither is a step that keeps an extraneous solution.
