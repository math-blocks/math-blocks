---
'@math-blocks/solver': patch
---

`solveQuadratic` and `solveProblem` solve a quadratic equation by taking square roots when it can't be factored and the variable only appears inside a square, e.g. `x^2 = 7` → `x = \pm\sqrt{7}` → `x = \sqrt{7}, x = -\sqrt{7}`, `3x^2 - 12 = 0` → `x^2 = 4` → … and `(x - 1)^2 = 4` → `x - 1 = \pm 2` → `x = 3, x = -1`. This adds three step kinds, `StepKind.IsolateSquare`, `StepKind.TakeSquareRootOfBothSides` and `StepKind.SplitPlusMinus`, and two section kinds, `SectionKind.IsolateSquare` and `SectionKind.TakeSquareRoot`. `x^2 = 0` has the single answer `x = 0`. `x^2 = -4` has no real solutions: the 'solve quadratic' step and the solution have `numberOfSolutions: NumberOfSolutions.None`, and the answer is the equation with the square alone on one side. `solveLinear` treats a root of a number, such as `\sqrt{7}` in `x - 1 = \sqrt{7}`, as a number.
