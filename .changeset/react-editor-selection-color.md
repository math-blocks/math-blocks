---
'@math-blocks/react': patch
---

`MathEditor` highlights a selection in the page's own `::selection` background color, if it sets one, the way selected text in an input is highlighted. A new `selectionColor` prop sets a color of your own instead.
