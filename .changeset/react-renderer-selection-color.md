---
'@math-blocks/react': patch
---

When a text selection takes in `MathRenderer`'s math, the math is highlighted in the page's own `::selection` background color, if it sets one, so that it matches the text selected around it.
