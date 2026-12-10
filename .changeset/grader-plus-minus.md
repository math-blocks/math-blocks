---
'@math-blocks/grader': patch
---

`checkStep` checks steps that solve a quadratic by taking square roots. It treats `x = \pm 2` as the same answer as `x = 2, x = -2`, solves each equation of a list such as `x - 1 = 2, x - 1 = -2`, and tries a quadratic as written before expanding it, so `(x - 1)^2 = 7` → `x - 1 = \pm\sqrt{7}` can be checked. Two quadratics with no real solutions, such as `x^2 = -4` and `x^2 + 4 = 0`, are equivalent.
