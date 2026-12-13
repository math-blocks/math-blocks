---
'@math-blocks/react': patch
---

`MathView` and `MathEditor` pick the colors of empty-row placeholders and lines with the shared `SceneGraph` paint helpers from `@math-blocks/typesetter`. What they draw doesn't change.
