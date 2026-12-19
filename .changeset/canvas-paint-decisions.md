---
'@math-blocks/canvas': patch
---

`drawScene` and `renderScene` pick colors with the shared `SceneGraph` paint helpers from `@math-blocks/typesetter`, and `PlaceholderStyle` is now `SceneGraph.PlaceholderStyle`. What they draw doesn't change.
