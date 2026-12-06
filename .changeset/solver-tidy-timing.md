---
"@math-blocks/solver": patch
---

`simplify` builds its tidy phases from per-rule tidy timings (attached, immediate or deferred). The default timings keep its steps unchanged. Adds two `StepKind` values, `WriteAsOneFraction` and `MultiplyByReciprocal`. They're for the rewrite inside a 'multiply fractions' or 'dividing by a fraction' step that has tidy steps attached, and the default timings don't produce them yet.
