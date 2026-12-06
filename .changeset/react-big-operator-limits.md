---
'@math-blocks/react': minor
---

In `MathEditor`, `\sum`, `\prod`, `\int` and `\lim` insert a big operator with the cursor in its lower limit. In display style it's drawn large with its limits above and below, as in TeX. The keypad's Limit key inserts the same node as `\lim`. In the MathML, an integral with limits puts them beside it, in `<msubsup>` or `<msub>`, as they're drawn, and an empty upper limit is left out.
