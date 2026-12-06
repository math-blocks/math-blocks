---
'@math-blocks/editor': patch
---

Pressing `/` after a large operator, such as ∑, ∏, ∫ or lim, now only takes what comes after the operator and its limits as the numerator. For example, `/` after `\sum_{i=0}^{\infty}1` makes `\sum_{i=0}^{\infty}\frac{1}{}` instead of putting the whole sum in the numerator. Right after the operator, `/` inserts an empty fraction.
