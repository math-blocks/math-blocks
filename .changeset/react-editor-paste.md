---
'@math-blocks/react': patch
---

Pasting into `MathEditor` reads the clipboard's text as TeX and inserts its math at the cursor, or in place of the selection. Delimiters such as `$…$` and `$$…$$` around the whole text are dropped.
