---
'@math-blocks/grader': patch
---

A correct step of an evaluate problem from `checkExpressionStep` now lists the variables it still hasn't substituted as `unsubstituted`, so an app can tell a correct step that still has values to put in from one that has them all. Subscripted variables, such as `c_1`, no longer get the value of `c`, and no longer compare equal to `c`.
