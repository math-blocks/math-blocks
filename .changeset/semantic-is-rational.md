---
'@math-blocks/semantic': patch
---

Add `util.isRational`, which says whether a node is a rational number made only of numbers, such as `2`, `-\frac{3}{4}` or `2^3`. Unlike `util.isNumber`, it's false for anything with a root in it, such as `\sqrt{3}`, and for a power whose exponent isn't a whole number. Those can't be evaluated with `util.evalNode`.
