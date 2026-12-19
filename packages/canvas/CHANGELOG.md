# @math-blocks/canvas

## 0.0.1

### Patch Changes

- fa37178: Add `@math-blocks/canvas`, which draws typeset math on an HTML `<canvas>` or an `OffscreenCanvas` with the Canvas 2D API, without React, React Native or Skia. `renderScene(canvas, scene, options)` sizes the canvas for the device's pixel ratio and draws the scene, and `drawScene(context, scene, options)` draws it on a 2D context as part of a drawing of your own. It draws what the SVG and Skia renderers draw, with the same options: `color`, `highlight`, `placeholders`, `placeholderColors` and `showHitboxes`.
- 8daeb37: `drawScene` and `renderScene` pick colors with the shared `SceneGraph` paint helpers from `@math-blocks/typesetter`, and `PlaceholderStyle` is now `SceneGraph.PlaceholderStyle`. What they draw doesn't change.
- Updated dependencies
  - @math-blocks/typesetter@0.2.4
