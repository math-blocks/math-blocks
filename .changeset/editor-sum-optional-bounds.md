---
'@math-blocks/editor': patch
---

`Editor.parse` reads sums and products without full limits instead of throwing: `\sum x` has no bounds, `\sum_i a_i` has only a bound variable, and any other lower limit without an upper one, such as `\sum_{x \in S} x` or `\sum_{i<j}`, is a condition. That includes `\sum_{i=1} i`, whose condition is `i = 1`. An upper limit still needs a lower limit of the form `i=…`.
