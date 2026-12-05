---
'@math-blocks/react': minor
---

`MathEditor` and `MathInput` now draw empty rows with solid placeholders by default: `emptyRowPlaceholders` defaults to `'solid'` instead of `'none'`. Each empty row inside the math, such as an empty numerator, subscript or matrix cell, shows a light gray box, as in MathQuill, and the empty row is as wide as the box. Pass `emptyRowPlaceholders="none"` to keep empty rows blank. `MathRenderer` still defaults to `'none'`.
