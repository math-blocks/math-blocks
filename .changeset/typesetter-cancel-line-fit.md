---
'@math-blocks/typesetter': patch
---

A cancel line now fits what it strikes out, reaching a little past its top and bottom, instead of spanning the full height of the row's cursor. It's never shorter than a digit, so `x` gets as long a line as `3`. In a fraction, this keeps it from running into the fraction bar.

A scene now has `overflow`, how many whole pixels its content reaches past its top and bottom. A cancel line on a glyph at the top or bottom of the scene can reach that far.
