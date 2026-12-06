---
'@math-blocks/solver': patch
---

Each substep of a system's solution says which equations it reads in a new `Step.inputs`: the given equations by index, and earlier steps' results by the index of the step. The first input is the equation the step starts from, and a 'substitute' step also lists the equation it takes its substitution from. For `3x − y = 6, x + 2y = −1`, substituting `x = 2 + y/3` into the second equation reads the second given equation and the result of the first step. `EquationRef` is exported.
