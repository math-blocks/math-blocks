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
  computer, run `start -- --tunnel` instead. Expo Go turns off some of the
  DevTools panels; see [Development build](#development-build) for an app
  that has them all.
- **In a browser:** press `w` in the terminal, or run
  `pnpm --filter @math-blocks/native-demo web`.

## Development build

Expo Go runs its own home screen as a second React Native host next to the
app. React Native DevTools (press `j` in the terminal, or "Open DevTools" in
the dev menu) turns off its Network and Performance panels when there's more
than one host, saying the app "has registered multiple React Native hosts".
A development build is the demo app on its own, with
[`expo-dev-client`](https://docs.expo.dev/versions/latest/sdk/dev-client/) in
place of Expo Go's home screen, so every DevTools panel works. It's also how
to try a native module, or a version of one, that Expo Go doesn't ship.

Build it once and install it on a phone, a simulator or an emulator. After
that it loads the JavaScript from the dev server, like Expo Go does, and only
needs building again when a native dependency or `app.json` changes.

- **On your computer,** with Xcode for iOS or Android Studio for Android:

  ```sh
  pnpm --filter @math-blocks/native-demo ios      # or android
  ```

  That runs `expo run:ios`, which generates `ios/` (or `android/`) from
  `app.json`, builds the app, installs it on a simulator and starts the dev
  server. Add `-- --device` to pick a phone plugged in by USB. An iPhone
  needs a free Apple developer account set as the signing team in Xcode. The
  generated folders are ignored by git; `npx expo prebuild --clean` makes
  them again from scratch.
- **With [EAS Build](https://docs.expo.dev/develop/development-builds/create-a-build/),**
  which builds in Expo's cloud and needs an Expo account:

  ```sh
  cd apps/native-demo
  npx eas-cli build --profile development --platform ios  # or android
  ```

  `eas.json` has a `development` profile for phones, installed from the link
  EAS prints, and a `development-simulator` profile for the iOS simulator.
  Registering an iPhone for an internal build needs a paid Apple developer
  account; Android has no such step.

Then start the dev server for the development build, rather than for Expo
Go, and open the app:

```sh
pnpm --filter @math-blocks/native-demo start:dev
```

`start` stays on Expo Go. Pressing `s` in the terminal switches between the
two.

## Web export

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

## Checking it on a phone

The e2e tests run on the web build only, so check these by hand in Expo Go,
on an iPhone and on an Android phone, before a release of
`@math-blocks/react-native` and after changes to touch handling, the keypad
or drawing. File a bug for anything that fails, saying which phone and OS.

**Fonts and drawing**

- [ ] The app opens and every font in the font picker loads and draws on each
      page.
- [ ] The MathView page draws the TeX typed into it, and its size,
      placeholder, hitbox and selection controls change the drawing.

**Typing**

- [ ] Tapping an editor brings up the math keypad, with the editor scrolled
      above it, and the system keyboard stays down.
- [ ] Each keypad tab types what its keys show, including fractions, roots,
      matrices and the trig tab.
- [ ] Backspace, undo, redo and the arrow keys, including in and out of a
      fraction, work from the keypad.
- [ ] With the system keyboard switch on (Unstyled page), typing works with the
      soft keyboard, including `/`, `^` and `_`, and autocomplete or
      dictation types text.
- [ ] With a hardware keyboard (Bluetooth, or the simulator's), typing works.
- [ ] Rotating to landscape and back lays the keypad out again and keeps the
      editor above it.
- [ ] The keypad theme picker switches it between light and dark.

**Touch**

- [ ] A tap puts the cursor where it was tapped, also to the right of the
      math, which goes to the end.
- [ ] A double tap selects all of the math.
- [ ] A long press then a drag selects, and a plain swipe scrolls long math
      without moving the cursor.
- [ ] Dragging the cursor moves it, with the loupe above the finger.
- [ ] After a selection, both handles show at its ends, drag, stay with the
      math while the page or the math scrolls, and show the loupe.
- [ ] Holding a drag near the editor's left or right edge scrolls long math
      (the "Every kind of node" input).
- [ ] Scrolling the page while an editor has the focus keeps the keypad up
      and the handles in place.

**MathInput**

- [ ] Each font size, variant and state (disabled, read-only, invalid) looks
      right, in the light and the dark system appearance.
- [ ] Pressing the box outside the math focuses it, with the cursor at the
      nearer end.
- [ ] The input in a sentence checks the answer when Enter is pressed.
- [ ] With a larger system text size (Dynamic Type on iOS, font size on
      Android), the math and the inputs grow, and shrink again when it's set
      back.

**Performance**

- [ ] Dragging the cursor or a handle on the "Every kind of node" input stays
      smooth. Expo Go's performance monitor (shake, then "Toggle performance
      monitor") shows the JS frame rate.

## What's here

The app has a page for each component. A font picker at the top switches the
font on every page, and a keypad picker switches the keypad between light and
dark. The app is wrapped in `MathProvider`, so focusing any editor
brings up the math keypad, and the page is a `MathScrollView`, which
scrolls the editor above it.

- **MathView** (`src/pages/view-page.tsx`): TeX in, math out, with
  its size, empty-row placeholders, hitboxes and selection.
- **MathInput** (`src/pages/input-page.tsx`): a few font sizes, each variant and state, and
  an input in a sentence that checks the answer when you press Enter.
- **Unstyled** (`src/pages/unstyled-page.tsx`): an `unstyled` `MathInput`,
  with no box, its TeX below it, and a switch to use the system keyboard in
  place of the keypad.

On the web, the page is in the URL's hash: `#view`, `#input` or `#unstyled`.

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
