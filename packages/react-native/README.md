# @math-blocks/react-native

React Native components for rendering and editing math, drawn with
[React Native Skia](https://shopify.github.io/react-native-skia/). They'll run
on iOS and Android, including in Expo Go, and on the web with
react-native-web.

**This package is being built and exports nothing yet.** The plan is in the
[React Native milestone](https://github.com/math-blocks/math-blocks/milestone/21):
`MathRenderer`, `MathEditor` and `MathInput`, sharing the typesetter, editor
and fonts with `@math-blocks/react`.

## Requirements

- React 19
- React Native 0.88 or later
- `@shopify/react-native-skia` 2.14 or later

These follow the versions Expo's SDK 58 lists.

## Development

The package uses React 19, while the rest of the repository uses React 18.
pnpm installs both: this package's `node_modules` has React 19 and its types,
and `pnpm-workspace.yaml` keeps `@types/react` from being hoisted, so that
packages that don't declare it still find React 18's types at the root.

### Tests

- **Components** run in jsdom with React Testing Library, the same as
  `@math-blocks/react`'s. Vitest aliases `react-native` to react-native-web
  (see the root `vitest.config.js`), and the tests mock Skia, whose `Canvas`
  needs a native module or CanvasKit.
- **Rendering** runs in Node with Skia's
  [headless mode](https://shopify.github.io/react-native-skia/docs/getting-started/headless),
  which draws with CanvasKit, Skia compiled to WebAssembly. A test draws off
  screen and checks the pixels. Vitest transforms Skia rather than loading it
  with `require()`, so that its imports of `react-native` get the alias too.
