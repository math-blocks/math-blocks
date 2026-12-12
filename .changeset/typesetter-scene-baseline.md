---
'@math-blocks/typesetter': patch
---

Add `SceneGraph.getSceneBaseline(scene)`, where the math's baseline is in the drawing, in pixels from its top, for lining math up with text, and `SceneGraph.getSceneMetrics(scene)`, which returns the drawing's `width`, `height` and `baseline` in one call.
