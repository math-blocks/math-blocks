---
'@math-blocks/react': patch
---

`MathRenderer` highlights its math in the page's own `::selection` background color, if it sets one, so that it matches selected text. That's both when a text selection takes in the math and when the math is selected on its own.
