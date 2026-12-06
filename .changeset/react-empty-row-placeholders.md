---
'@math-blocks/react': patch
---

Add placeholders for empty rows. With the new `emptyRowPlaceholders` prop on `MathEditor`, `MathInput` and `MathRenderer`, and the new `EmptyRowPlaceholders` type, a box is drawn in each empty row inside the math, such as an empty numerator, subscript, limit, radicand or matrix cell, so that users can see where the rows are. The styles are `'solid'` (a light gray box that disappears in the row the cursor is in, as in MathQuill), `'dashed'` (a dashed gray outline, blue and filled light blue in the row the cursor is in while the editor has focus) and `'none'` (blank). It defaults to `'none'`, so nothing changes unless the prop is set. A read-only editor or `MathRenderer` never shows the active state. The colours can be set with the `--math-placeholder-*` CSS variables, and follow the light or dark colour scheme by default. Placeholders aren't in the hidden MathML or the copied math.
