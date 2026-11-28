---
'@math-blocks/react': patch
---

`SceneRenderer`, and so `MathRenderer` and `MathEditor`, no longer render the selection layer when it's empty. This roughly halves the number of `<g>` elements for math with nothing selected.
