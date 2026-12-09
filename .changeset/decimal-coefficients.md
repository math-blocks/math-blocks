---
'@math-blocks/solver': patch
---

Simplifying keeps decimals as decimals when the result ends, e.g. `1.3b+7.8-3.2b` simplifies to `-1.9b+7.8` instead of `-\frac{19b}{10}+7.8`, and `\frac{x}{2.5}` to `0.4x`. The result is still a fraction when an input is a fraction or the decimal would repeat. Solving a linear equation with a decimal coefficient whose reciprocal isn't a whole number divides both sides by it, e.g. `\frac{-1.9x}{-1.9}=\frac{2.2}{-1.9}`, which also fixes `-1.9x=2.2` returning no solution.
