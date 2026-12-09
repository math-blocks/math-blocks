# Skia renderer prototype

A prototype of drawing `@math-blocks/typesetter` scene graphs with
[`@shopify/react-native-skia`](https://shopify.github.io/react-native-skia/),
the first step toward React Native versions of the `@math-blocks/react`
components. The app runs on the web: `react-native-web` stands in for React
Native and Skia draws with CanvasKit, its WebAssembly build.

```sh
pnpm install
pnpm --filter @math-blocks/native-demo start
```

## What's here

- `src/skia/scene-renderer.tsx` is a port of `SceneRenderer` from
  `packages/react/src/scene-renderer.tsx`. It draws the same layers
  (selection, content and hitboxes) with Skia's `Group`, `Path`, `Line`,
  `Rect` and `RoundedRect` in place of SVG elements. Glyph outlines become
  `SkPath`s, cached per font and glyph like the SVG renderer's `<defs>`.
  Pending glyphs and groups are drawn in a Skia layer at half opacity, which
  composites them as a whole, like CSS `opacity`.
- `src/skia/math-renderer.tsx` is a cut-down `MathRenderer`: it typesets a row
  and draws the scene. The font is a prop, since React Native has no CSS.
- `src/skia/keypad.tsx` tries off-screen rendering for an on-screen keypad.
  Each key's label is typeset once and drawn into an `SkImage` at the
  screen's pixel ratio, and one `Canvas` draws every key and its image, with
  transparent `Pressable`s on top for presses. The images are cached per font,
  label size, colors and pixel ratio. `KeypadStyle` sets the keys' size,
  shape, colors and border and the labels' color and size, so the look can be
  changed while the app runs.
- `src/app.tsx` is the demo page, built from React Native components.

## Differences from the SVG renderer

- Colors are props, not CSS: `color` replaces `currentColor`, and the
  placeholder colors replace the `--math-placeholder-*` custom properties.
- There's no hidden MathML, mouse or text selection, or reading of
  `font-variation-settings` from CSS. Those need the DOM.
- The cursor doesn't blink: the SVG renderer does that with a CSS animation.

## Off-screen rendering on the web

Skia's `drawAsImage` draws into `Surface.MakeOffscreen`, which on the web
makes a new WebGL context for each image. For 16 key labels that took about
2 seconds in headless Chromium, and browsers lose their oldest contexts past
about 16. The keypad records each label with `drawAsPicture` instead and plays
it into a CPU raster surface (`Surface.Make`): all 16 labels take about
250 ms the first time, while glyph outlines are first built, and about 20 ms
after a style change. A raster surface works the same way on iOS and Android.

## Web setup

`vite.config.ts` aliases `react-native` to `react-native-web`, resolves
`.web.js` files first, and defines `global` for Skia's web build.
`src/main.tsx` loads CanvasKit's `.wasm` before importing anything that uses
Skia. On iOS and Android, Skia is a native module and needs neither step.

The app uses React 19, which Skia requires, while the rest of the repo is on
React 18. It only imports packages that don't depend on React.
`react-native` is a dev dependency for its types only.
