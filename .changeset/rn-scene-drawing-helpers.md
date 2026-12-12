---
'@math-blocks/react-native': patch
---

`drawScene`, `drawSceneOnCanvas` and `drawSceneToPicture` draw glyphs and empty-row placeholders with the shared `SceneGraph` helpers from `@math-blocks/typesetter`. What they draw doesn't change.
