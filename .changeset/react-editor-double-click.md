---
'@math-blocks/react': patch
---

Double-clicking a `MathEditor`, on the math or on empty space beside it, selects all of the math, as it does in a `MathRenderer`. Before, a double-click only put the cursor where it was clicked. A read-only editor selects too, so its math can be copied.
