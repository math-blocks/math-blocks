---
'@math-blocks/solver': patch
---

Add `getApplicableProblems(node)`, which returns each `Problem` that `solveProblem` can solve for a node, with the variable filled in for linear and quadratic problems (one for each variable). It also says what kind of thing the node is, such as a linear equation or a system of linear equations, and lists its variables. A problem is only included when its answer differs from the node, so `x^2 + 5x + 6` can be factored but not simplified.
