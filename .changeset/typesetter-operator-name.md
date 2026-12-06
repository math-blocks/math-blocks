---
'@math-blocks/typesetter': patch
---

Draw an `operatorName` node upright as one word, with thin spaces the way TeX spaces an Op atom. There's one before it except at the start of a row or after a binary operator, a relation or an opening delimiter. There's one after it only before an ordinary char, such as the x in `\sin x`, and in `\sin^2 x` it goes after the script. A char that holds a whole name, as older trees have, is drawn the same way, where only its first letter used to be drawn. `glyphGroupsForRow` includes the letters of operator names.
