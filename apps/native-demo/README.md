# @math-blocks/react-native demo

A demo of [`@math-blocks/react-native`](../../packages/react-native), which
draws math with [React Native Skia](https://shopify.github.io/react-native-skia/).
It's an [Expo](https://expo.dev) app (SDK 58), so it runs on a phone in Expo
Go and on the web through `react-native-web`, where Skia draws with CanvasKit,
its WebAssembly build.

## Running it

From the repo root:

```sh
pnpm install
pnpm --filter @math-blocks/native-demo start
```

That starts Expo's dev server and prints a QR code.

- **On a phone:** install Expo Go from the App Store or Google Play. Scan the
  QR code with the Camera app on iOS, or from Expo Go on Android. The phone
  has to be on the same network as the computer. If it can't reach the
  computer, run `start -- --tunnel` instead.
- **In a browser:** press `w` in the terminal, or run
  `pnpm --filter @math-blocks/native-demo web`.

`pnpm --filter @math-blocks/native-demo build:web` exports a static web
build to `dist/`, and `serve` serves it. Skia needs WebGL there, which every
current browser has. `export` bundles the app for the web, iOS and Android.

## Tests

`pnpm e2e:native`, from the repo root, exports the web build and runs
Playwright tests on it (`e2e/native-demo/`): CanvasKit and the fonts load,
math draws, a `MathInput` takes a click and typed keys, the keypad comes up
on a phone-sized screen with the focused input scrolled above it, types into
it and redraws its labels in a new theme, and every font in the font picker
loads and draws. The components themselves are tested in
`packages/react-native`.

CI's "React Native demo" workflow runs on changes to the packages or the app.
It typechecks the app, exports it for every platform (iOS and Android as
Hermes bytecode) and runs these tests.

## What's here

The app has a page for each component. A font picker at the top switches the
font on every page, and a keypad picker switches the keypad between light and
dark. The app is wrapped in `MathKeypadProvider`, so focusing any editor
brings up the math keypad, and the page is a `MathKeypadScrollView`, which
scrolls the editor above it.

- **MathRenderer** (`src/pages/renderer-page.tsx`): TeX in, math out, with
  the renderer's size, empty-row placeholders, hitboxes and selection.
- **MathEditor** (`src/pages/editor-page.tsx`): an editor with its TeX below
  it, and a switch to use the system keyboard in place of the keypad.
- **MathInput** (`src/pages/input-page.tsx`): each size, variant and state, and
  an input in a sentence that checks the answer when you press Enter.

On the web, the page is in the URL's hash: `#renderer`, `#editor` or `#input`.

`src/fonts.ts` loads the fonts with `loadMathFont` from
`@math-blocks/react-native/expo` and the Metro assets in
`@math-blocks/fonts/native`. It imports all seven fonts so that the demo can
switch between them; an app imports only the ones it uses.

## Off-screen rendering on the web

Skia's `drawAsImage` draws into `Surface.MakeOffscreen`, which on the web
makes a new WebGL context for each image. For 16 key labels that took about
2 seconds in headless Chromium, and browsers lose their oldest contexts past
about 16. The keypad in `@math-blocks/react-native` records each label with `drawAsPicture` instead and plays
it into a CPU raster surface (`Surface.Make`). When this was measured, on an
early keypad with 16 keys, the labels took about 250 ms the first time, while
glyph outlines were first built, and about 20 ms after a style change. A raster surface works the same way on iOS and Android.

## Setup notes

- `metro.config.js` points `@math-blocks/*`, and
  `@math-blocks/react-native/expo`, at each package's `src/`, like the root
  demo's Vite config, and adds `.woff` to the asset extensions. Metro is told
  to ignore `tsconfig.json`'s `paths` (`experiments.tsconfigPaths` in
  `app.json`), which are only for type checking.
- On the web, `src/root.web.tsx` loads CanvasKit with `WithSkiaWeb` before
  importing the app. `postinstall` runs Skia's `setup-skia-web`, which copies
  `canvaskit.wasm` into `public/` (ignored by git). On iOS and Android Skia is
  a native module and needs neither step.
- The app uses React 19, which Skia requires, while the web packages stay on
  React 18. The app's `tsconfig.json` maps React's types to its own React 19
  types.
