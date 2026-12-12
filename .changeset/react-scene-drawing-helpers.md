---
'@math-blocks/react': patch
---

`MathView` and `MathEditor` draw glyphs and empty-row placeholders with the shared `SceneGraph` helpers from `@math-blocks/typesetter`. What they draw doesn't change.
