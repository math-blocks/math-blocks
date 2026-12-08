---
'@math-blocks/solver': patch
---

`simplify` and `solveProblem` no longer add a "simplify multiplication" step that leaves the math written the same, such as `-3.5x -> -3.5x` for `(-3.5)(x)`. A product whose only negative factor is the first one is left as it is. `reduce-fraction` now handles negative factors, e.g. `\frac{(-a)(b)}{b} -> -a` rather than `--a`, and "subtracting a negative is adding" applies to `a - (-b)(c)` too.
