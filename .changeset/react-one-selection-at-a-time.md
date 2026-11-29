---
'@math-blocks/react': patch
---

`MathEditor` shows its selection only while it has the focus, and clicking it clears the page's text selection. A mouse down on a `MathRenderer`'s math takes the focus from whatever has it, as a click on text does, so an editor no longer keeps its selection, or its copy handler, while a renderer's math is selected.
