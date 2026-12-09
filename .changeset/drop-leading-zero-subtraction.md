---
'@math-blocks/solver': patch
---

Dropping a zero at the start of a sum writes the subtraction after it as a negative, so `0 - 2y` simplifies to a well-formed `-2y`. Before, it left a lone subtraction, and solving `x = 0 - 2y` for `y` gave up after running out of depth.

Reducing a fraction also moves a negative sign in front when there's nothing to cancel, so `\frac{-1}{x^2}` simplifies to `-\frac{1}{x^2}`, the way reducing `\frac{-4}{6}` already gives `-\frac{2}{3}`.
