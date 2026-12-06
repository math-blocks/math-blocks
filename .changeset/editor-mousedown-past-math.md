---
'@math-blocks/react': patch
---

A mouse down in a `MathEditor` outside its math, such as in the space to the right of the math when a grid or flex layout stretches the editor, now puts the cursor at the nearest point of the math. Before, it left the cursor where it was, so a drag that started past the end of the math selected from the old cursor position instead of from the end.
