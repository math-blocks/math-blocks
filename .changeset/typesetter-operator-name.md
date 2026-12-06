---
'@math-blocks/typesetter': patch
---

Draw an `operatorName` node upright as one word, with a thin space on each side the way TeX spaces an Op atom: none next to a binary operator, a relation, a delimiter or punctuation, or at the start of a row, and after the scripts of `\sin^2 x`. A char that holds a whole name, as older trees have, is drawn the same way, where only its first letter used to be drawn. `glyphGroupsForRow` includes the letters of operator names.
