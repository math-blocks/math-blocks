# @math-blocks/canvas

Draws math on an HTML `<canvas>` with the Canvas 2D API. It draws the scene
graph that
[`@math-blocks/typesetter`](https://github.com/math-blocks/math-blocks/tree/main/packages/typesetter)
lays out, the same way the SVG renderer in
[`@math-blocks/react`](https://github.com/math-blocks/math-blocks/tree/main/packages/react)
and the Skia renderer in
[`@math-blocks/react-native`](https://github.com/math-blocks/math-blocks/tree/main/packages/react-native)
do. It has no dependency on React, React Native or Skia, so it fits an app
that already draws on a canvas, such as a diagram, a chart or a game, and
wants math in it.

## Usage

Typeset the math with `@math-blocks/typesetter`, then draw the scene:

```ts
import { renderScene } from '@math-blocks/canvas';
import * as Tex from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

// fontData is a math font loaded with @math-blocks/opentype.
const scene = Typesetter.typeset(Tex.parse('\\frac{a+b}{2}'), {
  fontData,
  baseFontSize: 32,
  mathStyle: Typesetter.MathStyle.Display,
  cramped: false,
  renderMode: Typesetter.RenderMode.Static,
  operators: Tex.operators,
});
renderScene(document.querySelector('canvas')!, scene);
```

- `renderScene(canvas, scene, options)` sizes the canvas to fit the math,
  clears it and draws the scene. It draws at `window.devicePixelRatio`
  canvas pixels to each CSS pixel, so the math is sharp on high-density
  screens, and sets an HTML canvas's CSS size to the math's size. Pass
  `pixelRatio` to choose another ratio.
- `drawScene(context, scene, options)` draws the scene on a 2D context, with
  its top-left corner at the context's origin, as part of a drawing of your
  own. It leaves the context's state as it found it. The drawing is
  `SceneGraph.getSceneSize(scene)` in size, and
  `SceneGraph.getSceneBaseline(scene)` says where its baseline is, to line it
  up with text.

Both work with an `OffscreenCanvas` too, such as one in a worker.

The options are:

- `color`: the color of the math where the scene doesn't give one, as any
  CSS color. Defaults to black.
- `highlight`: a color to fill the whole drawing with, behind the math.
- `placeholders`: `'solid'` (the default) or `'dashed'`, how to draw the
  placeholders in empty rows, for a scene typeset with
  `emptyRowPlaceholders`.
- `placeholderColors`: the placeholders' colors. Any left out are
  `SceneGraph.PLACEHOLDER_COLORS.light`'s.
- `showHitboxes`: draws the bounding box of each group and glyph.

## Pending glyphs

Pending glyphs, such as the closing parenthesis an editor adds as you type an
opening one, are drawn at half opacity. One with parts that overlap, such as
a stroked glyph or a parenthesis built from several pieces, is drawn on a
canvas of its own first, made with `OffscreenCanvas` or the canvas's
document, so that the overlaps aren't darker. Where neither is available, it's
drawn with `globalAlpha`, and the overlaps are a little darker.
