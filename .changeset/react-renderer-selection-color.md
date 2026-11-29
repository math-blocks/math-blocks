---
'@math-blocks/react': patch
---

`MathRenderer` highlights its math in the page's own `::selection` background color, if it sets one, so that it matches selected text. That's both when a text selection takes in the math and when the user selects the math on its own. A selection passed as the `selection` prop isn't the user's, so it's still highlighted in the system's `Highlight` color.
