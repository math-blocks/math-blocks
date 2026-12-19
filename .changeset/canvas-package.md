---
'@math-blocks/canvas': patch
---

Add `@math-blocks/canvas`, which draws typeset math on an HTML `<canvas>` or an `OffscreenCanvas` with the Canvas 2D API, without React, React Native or Skia. `renderScene(canvas, scene, options)` sizes the canvas for the device's pixel ratio and draws the scene, and `drawScene(context, scene, options)` draws it on a 2D context as part of a drawing of your own. It draws what the SVG and Skia renderers draw, with the same options: `color`, `highlight`, `placeholders`, `placeholderColors` and `showHitboxes`.
