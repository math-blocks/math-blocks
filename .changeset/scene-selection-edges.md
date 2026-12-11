---
'@math-blocks/typesetter': patch
---

Record the edges of the selection highlight on the typeset scene as `selectionStart` and `selectionEnd`, caret-wide boxes as tall as the highlight, so that an editor can draw handles at both ends of a selection. They're the edges of what's drawn, so a selection widened to a whole fraction has them at the fraction's sides.
