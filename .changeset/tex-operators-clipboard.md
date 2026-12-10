---
'@math-blocks/tex': patch
---

Export `operators`, the macros that stand for themselves (such as `sin` and `lim`), for the typesetter context, and the TeX side of copying and pasting: `selectionToTeX(row, selection)` and `rowFromClipboard(text)`, which reads pasted TeX and drops delimiters such as `$…$`.
