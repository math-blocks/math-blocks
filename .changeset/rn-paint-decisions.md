---
'@math-blocks/react-native': patch
---

`drawScene`, `drawSceneOnCanvas` and `drawSceneToPicture` no longer draw a line whose stroke is `'none'`. They used to draw it in black, and the SVG renderer draws nothing. They also pick colors with the shared `SceneGraph` paint helpers from `@math-blocks/typesetter`.
