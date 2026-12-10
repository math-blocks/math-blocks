---
'@math-blocks/solver': patch
---

Distributing writes a fraction times a whole number as a fraction, e.g. `2(\frac{1}{3} + x) -> \frac{2}{3} + 2x`, instead of `fraction.js`'s repeating decimal (`0.(6)`), and keeps the sign of a negative coefficient, e.g. `(x - 1)(--1) -> --x - 1`.
