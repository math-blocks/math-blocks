---
'@math-blocks/solver': minor
---

`Step.section` now says what each part of a solution sets out to do, instead of being `true`. It's a `Section` with a `SectionKind` (`SolveFor`, `SubstituteBack`, `Factor` or `SplitIntoCases`) and, for `SolveFor` and `SubstituteBack`, the `variable`. It's set only on the step that starts a part, so a system's sections are solving the first equation for one variable, substituting into the second and solving it for the other, and substituting back. A quadratic's are factoring, splitting into cases, and solving each case. `Section` and `SectionKind` are exported.
