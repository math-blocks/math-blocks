---
'@math-blocks/react': patch
---

In `MathEditor`, typing `^` or `_` right after a superscript or subscript now adds the other script to it, or moves back into the script it already has, instead of starting a new one. For example, `\sum`, `_`, `i=0`, ArrowRight, `^`, `\infty` now draws the ∞ above the `i=0` instead of after it.
