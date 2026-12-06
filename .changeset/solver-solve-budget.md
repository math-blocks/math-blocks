---
"@math-blocks/solver": minor
---

Give each solve a budget of steps, expression size, nesting depth and time. `simplify`, `solveLinear`, `solveQuadratic` and `solveProblem` now return `{ kind: 'gave-up', reason }` when they run out, instead of megabytes of steps or a crash, so their return types include the new `GaveUp` type. Check for it with `isGaveUp`. Each of them takes an optional `{ limits }` argument to override `DEFAULT_SOLVE_LIMITS` (200 steps, 500 nodes, 100 levels of nesting, 1 second).
