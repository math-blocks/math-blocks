---
'@math-blocks/typesetter': patch
---

Space a matrix's rows the way TeX spaces an array. Each row is now at least as tall and as deep as a strut, 0.85em and 0.35em, so rows of short cells, like x-height letters, sit 1.2em apart instead of touching. Rows that are taller or deeper than the strut, such as rows of fractions, get a 0.1em gap, TeX's `\lineskip`, so they don't touch either. The rows are spaced the same way in static and dynamic mode, so a matrix is as tall in `MathRenderer` as in `MathEditor`.
