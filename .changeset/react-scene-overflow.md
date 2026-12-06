---
'@math-blocks/react': patch
---

`SceneRenderer`, and so `MathRenderer` and `MathEditor`, no longer clip the ends of a cancel line that reaches past the top or bottom of the math. The SVG grows by the scene's `overflow`, and negative margins keep it the same size in the layout, so the baseline doesn't move. When there's overflow, these margins replace any vertical margins passed in `style`.
