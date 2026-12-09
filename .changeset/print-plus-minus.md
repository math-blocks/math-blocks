---
'@math-blocks/editor': patch
---

`print` prints `\pm` and `\mp` signs (`UnaryPlusMinus` and `UnaryMinusPlus` nodes), such as `x = \pm 2`, instead of throwing. A negated root, such as `-\sqrt{7}`, is printed without parentheses.
