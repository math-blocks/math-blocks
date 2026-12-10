---
'@math-blocks/solver': patch
---

Solves equations with the variable in a denominator, such as `1/x + 1 = 2`, with a new `SolveRationalEquation` problem that `getApplicableProblems` offers for them (as a `'rational equation'`). The solution notes the restrictions (`StepKind.NoteRestrictions`, e.g. `x ≠ 0`), multiplies both sides by the least common denominator (`StepKind.MultiplyBothSidesByLcd`, with `MultiplyEachTerm` and `CancelDenominators` substeps), solves what's left with the linear or quadratic solver, and drops any solution that breaks a restriction (`StepKind.CheckForExtraneousSolutions`). When every solution is extraneous, the answer is `∅`. When every value but the restricted ones works, as in `x/x = 1`, the answer is the restrictions, e.g. `x ≠ 0`.
