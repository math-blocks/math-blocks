---
'@math-blocks/solver': patch
---

`solveProblem` lists a system's answer in the sorted order of its variables, e.g. `x = 11/7, y = -9/7` for `3x - y = 6, x + 2y = -1`. It used to list `y` first. A system with no solution or infinitely many still lists the relation between numbers first, e.g. `0 = -6`.
