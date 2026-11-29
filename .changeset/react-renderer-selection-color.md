---
'@math-blocks/react': patch
---

`MathRenderer` highlights selected math in the page's own `::selection` background color, if it sets one, so that it matches selected text. That covers a text selection that takes in the math, a selection the user makes in the math, and a selection passed as the `selection` prop. A new `selectionColor` prop sets a color of your own instead.
