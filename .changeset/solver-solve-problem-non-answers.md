---
'@math-blocks/solver': patch
---

`solveProblem` returns `undefined` instead of an answer that isn't one. That covers solving something that isn't a relation (or a system of equations) as a linear or quadratic relation, solving for a variable that isn't in the relation, and a result that doesn't end up solved for the variable. A relation between numbers, such as `1 = 2`, is still its own answer.

`solveLinear` no longer treats a relation such as `y = 3` as already solved for `x`.

A `Solution` for a linear relation or a system of equations now has `numberOfSolutions`, which says whether there's one solution, none, or infinitely many. `NumberOfSolutions` and the `Solution` type are exported.
