---
'@math-blocks/react': patch
---

In `MathEditor`, pressing `/` after a large operator, such as ∑, ∏, ∫ or lim, now only takes what comes after the operator and its limits as the numerator, instead of the whole sum. This comes from the fix in `@math-blocks/editor`.
