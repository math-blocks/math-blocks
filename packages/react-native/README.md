# @math-blocks/react-native

React Native components for rendering and editing math, drawn with
[React Native Skia](https://shopify.github.io/react-native-skia/). They run
on iOS and Android, including in Expo Go, and on the web with
react-native-web for development and testing (see [On the web](#on-the-web)).

It exports:

- `MathView`, which draws math;
- `MathInput`, which edits math in a box that looks like a text field, or
  without one, with touch selection, handles and a loupe;
- `MathProvider`, which goes around the app and shows a math keypad in place
  of the system keyboard, and `MathScrollView`, which keeps the focused
  editor above the keypad;
- `useMathScene` and `typesetMath`, which typeset math as `MathView` does,
  and `drawScene`, `drawSceneOnCanvas`, `drawSceneToPicture` and
  `useScenePicture`, for drawing it in a Skia drawing of your own;
- `loadMathFont`, from `@math-blocks/react-native/expo`.

It shares the typesetter, the editing model and the fonts with
`@math-blocks/react`, so math looks and edits the same on the web and on a
phone. The package is below 1.0, so its API may still change in a minor
release; the changelog says when it does.

## Installation

```sh
npm install @math-blocks/react-native @math-blocks/react-common @math-blocks/fonts @math-blocks/tex
npx expo install @shopify/react-native-skia react-native-gesture-handler expo expo-asset
```

`@math-blocks/react-common` has `FontDataContext`, which every component reads
the font from, `@math-blocks/fonts` the fonts, and `@math-blocks/tex`
`parse`, to write math as TeX. An app without Expo installs the native
packages with its package manager and leaves out `expo` and `expo-asset`
(see [Without Expo](#without-expo)).

### Requirements

- React 19
- React Native 0.88 or later
- `@shopify/react-native-skia` 2.14 or later
- `react-native-gesture-handler` 3.3 or later

These follow the versions Expo's SDK 58 lists. In an Expo app, install the
native ones with `npx expo install`, so that they match the app's SDK.
`MathInput` recognizes touches with gesture-handler and wraps
itself in its `GestureHandlerRootView`, so an app doesn't need its own,
though one around the app does no harm. `expo` and `expo-asset` are
optional: only `@math-blocks/react-native/expo` needs them (see below).

## Loading a font

Math needs a font, as a `FontData` from `@math-blocks/opentype`, before it can
be drawn. `@math-blocks/fonts/native` has each font's subsets as Metro assets,
one entry per font, so an app bundles only the fonts it imports. In an Expo
app, `loadMathFont` from `@math-blocks/react-native/expo` loads one:

```tsx
import stixTwoMath from '@math-blocks/fonts/native/stix-two-math';
import { FontDataContext } from '@math-blocks/react-common';
import { MathView } from '@math-blocks/react-native';
import { loadMathFont } from '@math-blocks/react-native/expo';
import { parse } from '@math-blocks/tex';

const fontData = await loadMathFont(stixTwoMath, ['calculus']);

<FontDataContext.Provider value={fontData}>
  <MathView math={parse('x^2+1')} />
</FontDataContext.Provider>;
```

Metro needs `woff` in its asset extensions to bundle the subsets. In
`metro.config.js`:

```js
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('woff');
module.exports = config;
```

`loadMathFont` always loads the `base` subset, plus the glyph groups you list (see
`glyphGroups` in `@math-blocks/opentype`). Characters in groups that aren't
loaded are drawn as placeholders, and `MathView`'s `onMissingGlyph` names
the group to load. It resolves each subset with `expo-asset` and fetches it
with `expo/fetch`, since React Native's own `fetch` can't always return an
`ArrayBuffer`.

The Expo helpers are in their own entry because Metro fails to bundle an
import it can't resolve: an app without Expo can import
`@math-blocks/react-native` without having `expo-asset` installed.

### Without Expo

An app without Expo loads the subsets however it can get their bytes, and
builds the `FontData` with `loadFontSubsets`:

```ts
import { getFontData, loadFontSubsets } from '@math-blocks/opentype';

const font = await loadFontSubsets(['calculus'], async (group) => {
  // Return the subset's bytes as an ArrayBuffer, or anything with an
  // arrayBuffer() method, such as a fetch Response. For example, from files
  // bundled with the app, or from a copy of
  // node_modules/@math-blocks/fonts/subsets/stix-two-math/ on a server.
  return fetch(`https://example.com/fonts/stix-two-math/${group}.woff`);
});
const fontData = getFontData(font, font.familyName);
```

The subsets are WOFF files. `@math-blocks/opentype` decompresses them with
`DecompressionStream` where there is one, and with fflate on Hermes, which has
none.

## MathView

`MathView` typesets math and draws it in a Skia `Canvas`, in a view the
size of the math. It reads the font from `FontDataContext` in
`@math-blocks/react-common`:

```tsx
import { FontDataContext } from '@math-blocks/react-common';
import { MathView } from '@math-blocks/react-native';
import { parse } from '@math-blocks/tex';

<FontDataContext.Provider value={fontData}>
  <MathView math={parse('x^2+1')} fontSize={32} color="#222" />
</FontDataContext.Provider>;
```

It takes the props of the web `MathView` that don't need the DOM: `math`,
`fontSize`, `mathStyle`, `renderMode`, `radicalDegreeAlgorithm`,
`glyphStrokeWidth`, `fontVariations`, `emptyRowPlaceholders`, `selection`,
`showHitboxes` and `onMissingGlyph`. React Native has no CSS for it to read
colors from, so they're props too: `color`, `selectionColor` and
`placeholderColors`. `onLayoutMetrics` reports where the math's baseline is,
for lining it up with text (see [Inline math in text](#inline-math-in-text)).

Screen readers read it as an image whose label is the math's TeX, e.g.
`\frac{1}{2}`. Pass `aria-hidden` to hide it from them, for example when the
math is decorative or the app gives its own description.

### Inline math in text

`onLayoutMetrics` reports the math's `width`, `height` and `baseline` (the
distance from the top of the view to the line the math sits on) after
render, and again when they change. A view inside a `Text` is laid out
inline with its bottom on the text's baseline, so move the math down by its
depth, `height - baseline`, for it to sit on the same line as the text:

```tsx
const InlineMath = ({ math }: { math: CharRow }) => {
  const [depth, setDepth] = React.useState(0);
  return (
    <MathView
      math={math}
      fontSize={18}
      mathStyle={MathStyle.Text}
      onLayoutMetrics={({ height, baseline }) => setDepth(height - baseline)}
      style={{ transform: [{ translateY: depth }] }}
    />
  );
};

<Text style={{ fontSize: 18, lineHeight: 40 }}>
  The roots of <InlineMath math={parse('ax^2+bx+c')} /> are…
</Text>;
```

A transform doesn't change the line's height, so give the text a
`lineHeight` with room for fractions above and below the line. The demo's
MathView page has an example.

## MathInput

`MathInput` edits math, in a box that looks like a text field. It takes the
web `MathInput`'s props, except that it's sized with `fontSize`, like `Text`,
rather than with a `size`, and the web `MathEditor`'s props that don't need
the DOM, such as `renderMode`, `fontVariations` and `onCursorMove`:

```tsx
import { MathInput } from '@math-blocks/react-native';

<MathInput
  placeholder="Your answer"
  fontSize={30}
  variant="filled"
  invalid={wrong}
  suffix={<Text>cm</Text>}
  onChange={(state) => setAnswer(state.row)}
  onSubmit={(state) => check(state.row)}
/>;
```

- `fontSize` is the math's font size, 22 by default, or 18 for an inline
  input. The padding, minimum height and corner radius grow with it: at 22
  they're the web input's medium size's, and 16 and 30 come close to its
  small and large sizes.
- `variant` is `outlined` (the default), `filled` or `underlined`.
- `inline` makes a small box that sits in a line of text, in a row of views.
- `disabled`, `readonly` and `invalid` change the look. A disabled input
  can't be focused or edited, and draws the math muted. A read-only one can
  be focused and selected but not changed.
- `placeholder` shows while the math is empty. A string is drawn as text and
  is also the screen reader hint, unless you pass `accessibilityHint`. Any
  other node is drawn as it is.
- `suffix` is drawn at the box's right end, for units or a status.

Pressing the box outside the math focuses the editor, with the cursor at
whichever end of the math is nearer.

The look is a `StyleSheet` with the web input's spacing and colors, light or
dark from `useColorScheme()`. The colors are in `MATH_INPUT_COLORS`. To change
it, pass `style` for the box or `styles` for its parts (`root`, `math`,
`placeholder` and `suffix`), which go after the built-in styles. `unstyled`
leaves out the built-in look (the border, padding, background and the
placeholder's position), so that `style` and `styles` are all there is: use
it for math that's edited in place, without a box, or in a box of your own:

```tsx
<MathInput
  unstyled
  fontSize={32}
  color={theme.text}
  style={{ padding: 8 }}
  onChange={(state) => setRow(state.row)}
/>
```

When the input is given a `testID`, the editor gets it with `-editor` added,
the view around the math `-math`, the placeholder `-placeholder` and the
suffix's view `-suffix`.

### Editing

The math in the box edits with the same editing model as the web
`MathEditor`: the same reducer, key mapping and commands. Like `MathView`, it
reads the font from `FontDataContext`.

Pass the same `math` object until you mean to start the editor over: a new
`math`, even one with the same math, resets it. Keep it in state or a ref,
rather than parsing it on each render.

It takes keys from a hidden `TextInput`, which it focuses when it's pressed.
Key presses go through `keyToAction` from `@math-blocks/editor`, so `/` makes
a fraction, `^` a superscript and `_` a subscript, as on the web. Text that
arrives without key presses, from autocomplete, dictation or an IME, is typed
with `textToActions`. Autocorrect and autocapitalize are off. Enter calls
`onSubmit` and keeps the focus.

The cursor blinks while the editor has the focus. `onCursorMove` gets its box
in the window, from `measureInWindow`, after each change. Inside a
`MathProvider`, focusing the editor shows the math keypad in place of
the soft keyboard. Pass `showSoftInputOnFocus` to choose the keyboard
yourself: `true` for the soft keyboard, or `false` to keep it down when the
app shows a keypad of its own.

Its `ref` is a `MathInputHandle`, with the same methods as the web editor's
handle: `insert`, `run`, `apply`, `getState`, `focus` and `blur`. `refresh`
does nothing, since there's no CSS to read font settings from.

Screen readers read the math's TeX as the editor's name, or as its value when
you name it with `aria-label`. Pressing it, or activating it with a screen
reader, focuses it.

On iOS and Android, a `TextInput` reports only some keys: arrow keys on a
hardware keyboard don't reach it. Tap to move the cursor, use the keypad's
navigation keys, or call the handle's `run`, for example from buttons.

The editor is never wider than the space it's given. Past that, the math
scrolls sideways, and the editor scrolls just enough to keep the cursor in
view after each change, and when the editor gets narrower or wider. A swipe
scrolls without moving the cursor.

Touches on the math work like this:

- A tap focuses the editor and puts the cursor where it was tapped.
- On iOS and Android, a long press puts the cursor where it was pressed, and a
  drag after it selects, as in a text field. A drag without a long press
  scrolls.
- On the web, a mouse drag on a focused editor selects straight away. On an
  editor without the focus, it's left to the page.
- A drag that selects goes up to the start or end of the math when it goes
  past it, and the math doesn't scroll while it's selecting.
- A double tap selects all of the math, like a double click in the web
  editor.
- On a focused editor with nothing selected, a drag that starts on the
  cursor, or close to it, moves the cursor straight away, with no long press,
  and doesn't scroll.
- While a finger moves the cursor, drags to select, or drags a selection
  handle, a loupe above the editor shows the math under it, magnified to
  look like a 40 pt font (at least 1.25×, at most 2.5×). When there isn't
  room above the editor for the math at that size, the loupe zooms out, down
  to 1×, and if it still doesn't fit, it goes beside the finger instead. It
  never goes below the editor, where the finger would hide it. It hides when
  the finger lifts. A mouse gets no loupe. Like the selection handles, it's
  drawn by the `MathProvider` around the editor, so an editor without one
  has none.
- When math is wider than the editor, a drag that moves the cursor, selects,
  or drags a handle scrolls the math while it holds within 32 pt (a quarter
  of the width, in a narrower editor) of the
  editor's left or right edge, faster the nearer it is, so that it can reach
  math out of view without letting go. It stops at the math's start and end.

The view the math is drawn in has the input's `testID` with `-editor-math`
added, and the `ScrollView` around it `-editor-scroll`.

## Text size

`MathView` and `MathInput` follow the system text size, as
React Native's `Text` does: Dynamic Type on iOS, and the font size setting on
Android. Their `fontSize` is the size at the default text size, and it's
multiplied by the window's `fontScale`, so that math grows with the text
around it, and changes when the user changes the setting. `MathInput`'s box
grows with its math, and a string placeholder scales as `Text` does.

They take `Text`'s two props for it:

- `allowFontScaling={false}` draws the math at `fontSize` whatever the text
  size, for math that has to fit a fixed space.
- `maxFontSizeMultiplier` limits how far the text size scales it, e.g. `1.5`.
  Leave it out, or pass `0`, for no limit.

The math keypad's keys keep their size, since they're sized to fit the
screen. The math on them doesn't scale; their text labels, such as the tab
names, do, as `Text` does.

## MathProvider

`MathProvider` goes around the app, or a screen, and gives the editors inside
it what a phone needs around them: an on-screen keypad for math, shown in
place of the system keyboard while a `MathInput` inside it has
the focus, and the layer that the selection handles and the loupe are drawn
in. Put one around the app rather than one
per input, inside `FontDataContext`, whose font it draws the math on its keys
in:

```tsx
import {
  MathInput,
  MathProvider,
  MathScrollView,
} from '@math-blocks/react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

<MathProvider insets={useSafeAreaInsets()}>
  <MathScrollView>
    <MathInput placeholder="Your answer" />
  </MathScrollView>
</MathProvider>;
```

- The keypad slides up from the bottom when an editor gets the focus, and
  down when none has it. It types into the editor with the focus, and keeps
  the system keyboard down.
- Tabs switch between palettes of keys. The first, shown at the start, has
  numbers and arithmetic, laid out like a calculator. The others have
  letters, operators and relations, structures (fractions, roots, superscripts,
  subscripts and delimiters), Greek letters, trigonometry (with θ, π and
  the inverse and hyperbolic functions), calculus, and matrices.
- Beside every palette are keys that edit and move the cursor, since phones
  have no arrow keys:
  - ← and → step into and out of fractions, superscripts and matrix cells.
  - ↑ and ↓ move between a numerator and its denominator, and between the
    rows of a matrix.
  - "‹ out" and "out ›" jump out of the fraction, superscript or cell the
    cursor is in, to just before or after it.
  - Undo and redo, which the editor has no other way to do on a phone.
  - ⌫ deletes, and ⌨↓ hides the keypad.
- On a phone turned sideways, the keypad has three rows of keys, wider and
  shorter, rather than five, so that it leaves more of the screen for the
  app. Palettes such as the numbers there have a few extra keys, in the room
  the wider rows leave. A tablet, or a window wide enough and tall enough,
  keeps the upright layout.
- The system keyboard never shows: it has characters that make no sense in
  math, and that math fonts have no glyphs for. Letters have their own tab.
- The keypad takes space from the bottom of the provider's children, as the
  system keyboard takes space from the screen. `MathScrollView` is a
  `ScrollView` that scrolls the focused editor above the keypad. It takes
  the same props as `ScrollView`.
- `insets` is space to leave at the edges of the screen, such as the safe
  area insets from `useSafeAreaInsets()`, passed as they are. The keys keep
  clear of the bottom one, for the home indicator, and of the left and right
  ones, for a notch when the phone is turned sideways. The loupe keeps clear
  of the top, left and right ones.
- `keypadStyle` changes the look: colors, sizes and the label size. The
  light and dark looks are in `MATH_KEYPAD_STYLES`.

The math on the keys is typeset once and drawn off screen into images, which
one `Canvas` draws, so the keypad needs one Skia surface rather than one per
key. On the web, the images are drawn on the CPU, since Skia's
`drawAsImage` makes a WebGL context per image there.

An editor that sets `showSoftInputOnFocus` doesn't use the keypad, nor does a
read-only or disabled one. When the provider is given a `testID`, the keypad
gets it with `-keypad` added.

### Modals and popovers

The keypad is drawn in the window that `MathProvider` is in. Anything that
opens a new native window draws on top of it, so the keypad would be hidden
behind. That includes React Native's `Modal`, react-native-screens' `modal`,
`formSheet` and `pageSheet` presentations (which Expo Router's modal screens
use), and popover libraries that wrap `Modal`. Put a `MathProvider` inside
each of these that has a `MathInput` in it. The editors use
the nearest provider, so its keypad shows above the modal's content:

```tsx
<Modal visible={visible}>
  <MathProvider insets={insets}>
    <MathInput />
  </MathProvider>
</Modal>
```

Overlays drawn in the app's own window need no provider of their own. These
include absolutely positioned views, portal-based sheets and popovers, and
popover libraries in a mode that doesn't use `Modal`. Render them inside
`MathProvider`, though: an overlay whose portal host is outside the provider
can draw over the keypad.

## Drawing math yourself

To draw math as part of a Skia drawing of your own, such as labels in a
diagram, typeset it with `useMathScene(math, options)`, then draw the scene
with `drawScene` or `drawSceneOnCanvas`. The hook takes the props of
`MathView` that change how the math is laid out: `fontSize` (scaled by the
system text size, with `allowFontScaling` and `maxFontSizeMultiplier`),
`mathStyle`, `renderMode`, `radicalDegreeAlgorithm`, `glyphStrokeWidth`,
`fontVariations`, `emptyRowPlaceholders`, `selection`, `selectionColor` and
`onMissingGlyph`. `MathView` uses it too, so the math matches a `MathView`
with the same props. It reads the font from `FontDataContext`, and typesets
again only when the math or one of the options' values changes.

```tsx
import { Canvas, Group } from '@shopify/react-native-skia';
import { drawScene, useMathScene } from '@math-blocks/react-native';
import { parse } from '@math-blocks/tex';

const Label = ({ x, y }: { x: number; y: number }) => {
  const { scene, width } = useMathScene(parse('\\frac{1}{2}'), {
    fontSize: 20,
  });
  return (
    <Group transform={[{ translateX: x - width / 2 }, { translateY: y }]}>
      {drawScene(scene, { color: 'navy' })}
    </Group>
  );
};
```

The hook also returns the math's `baseline`, in pixels from the top of the
drawing, for lining it up with text or anchoring a label by its baseline.
`SceneGraph.getSceneBaseline(scene)` in `@math-blocks/typesetter` gives it
for any scene.

`typesetMath(math, options)` does the same without React: it takes the font
as `fontData` and the final `fontSize`, after any scaling, and returns the
characters the font can't draw as `missingGlyphs` rather than reporting them.

### drawScene

`drawScene(scene, options)` returns the Skia element that draws a typeset
scene, without a `Canvas`, for drawing math as part of something else, or
off screen with Skia's `drawAsPicture`. The drawing's top-left corner is at
(0, 0), and its size is `SceneGraph.getSceneSize(scene)` from
`@math-blocks/typesetter`.

The scene is drawn as one Skia picture, recorded with canvas calls, rather
than as an element for each glyph, which is several times quicker to draw.
The picture is recorded again only when the scene or one of the options
changes, and disposed of once it's replaced or the element unmounts.

#### Drawing several scenes in one picture

A drawing with several pieces of math in it, such as a diagram with math
labels over a background, is quickest recorded as one picture, rather than
with a `drawScene` element for each label. `drawSceneOnCanvas(canvas, scene,
options)` draws a scene with Skia's canvas calls, with its top-left corner at
the canvas's origin, and leaves the canvas's transform as it found it:

```tsx
import * as React from 'react';
import { Canvas, Picture, Skia } from '@shopify/react-native-skia';
import { drawSceneOnCanvas } from '@math-blocks/react-native';

const Diagram = ({ labels }: Props) => {
  const picture = React.useMemo(() => {
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording();
    drawBackground(canvas);
    for (const { scene, x, y } of labels) {
      canvas.save();
      canvas.translate(x, y);
      drawSceneOnCanvas(canvas, scene, { color: 'navy' });
      canvas.restore();
    }
    const picture = recorder.finishRecordingAsPicture();
    recorder.dispose();
    return picture;
  }, [labels]);
  // Dispose of each picture a frame after it's replaced.
  React.useEffect(
    () => () => requestAnimationFrame(() => picture.dispose()),
    [picture],
  );
  return (
    <Canvas style={{ width: 300, height: 200 }}>
      <Picture picture={picture} />
    </Canvas>
  );
};
```

`drawSceneToPicture(scene, options)` records one scene as a picture. Whoever
records a picture owns it and must dispose of it once nothing draws it: on the
web it lives in CanvasKit's memory, which isn't garbage collected, and on
iOS and Android it's freed only when its JavaScript object is collected.
Dispose of a replaced picture a frame after the new one is drawn, as above,
since a canvas may still be drawing it. `useScenePicture(scene, options)` does
this for one scene in a component: it returns the scene's picture, recorded
again only when the scene or one of the options' values changes.

## Not supported yet

- **Copy, cut and paste** of math
  ([#1490](https://github.com/math-blocks/math-blocks/issues/1490)).
- **Color and cancel** from the keypad, which the web keypad's Style palette
  has ([#1491](https://github.com/math-blocks/math-blocks/issues/1491)).
- **A hardware keyboard's arrow keys and shortcuts** on iOS and Android,
  which React Native's `TextInput` doesn't report. Typing works.
- **Selecting** math drawn by `MathView`, which the web `MathView` allows
  along with the page's text.
- **Android's insertion handle**, the teardrop under the cursor after a tap
  ([#1477](https://github.com/math-blocks/math-blocks/issues/1477)).
- **Reading font settings from CSS**, such as the web editor's `refresh`:
  React Native has no CSS, so fonts, sizes and colors are props.

## Development

The package uses React 19, while the rest of the repository uses React 18.
pnpm installs both: this package's `node_modules` has React 19 and its types,
and `pnpm-workspace.yaml` keeps `@types/react` from being hoisted, so that
packages that don't declare it still find React 18's types at the root.

### On the web

The web build (react-native-web, with Skia drawing through CanvasKit) is for
developing and testing: the demo and the e2e tests run on it. It has a limit
that iOS and Android don't: each Skia `Canvas` takes a WebGL context of its
own, and browsers only keep about 16 of them on a page. Past that, the oldest
canvases stop drawing. So on the web, `MathView` and `MathInput` don't draw
into a Skia `Canvas`: they play their math's picture back on the CPU, with a
raster surface, and put the pixels in a plain `<canvas>` with a 2D context.
A page can then have as much math as it likes. Only the keypad, and the loupe
while it's shown, take a WebGL context each. Off-screen drawing, such as the
keypad's key images, uses the CPU on the web for the same reason. On iOS and
Android, everything draws on the GPU.

### Tests

The package's tests are a Vitest project of their own (see the root
`vitest.config.js`). It aliases `react-native` to react-native-web, picks
Skia's web build, and gives every import of `react` from source React 19,
including the imports in packages such as `@math-blocks/react-common`, which
would otherwise get React 18.

- **Components** run in jsdom with React Testing Library, the same as
  `@math-blocks/react`'s. The tests mock Skia, whose `Canvas` needs a native
  module or CanvasKit.
- **Rendering** snapshots list the canvas calls a scene is drawn with. A few
  tests also draw with Skia's
  [headless mode](https://shopify.github.io/react-native-skia/docs/getting-started/headless),
  which draws with CanvasKit, Skia compiled to WebAssembly, in Node, and check
  the pixels. Vitest transforms Skia rather than loading it with `require()`,
  so that its imports of `react-native` get the alias too.
- **Image** snapshots are PNGs in `src/__tests__/__image_snapshots__/`, drawn
  the same headless way, one for each feature of `drawScene`. They're in the
  repo so that a PR that changes how something looks shows the before and
  after images in GitHub's diff. A test fails when any pixel
  differs, and writes what it drew next to the snapshot as `<name>.actual.png`
  (ignored by git). Run `pnpm vitest run --project react-native -u` to accept
  the new images. A missing snapshot is written on the first run, except in CI.
- **iOS and Android** behaviour runs in Jest, in `*.native.test.tsx` files,
  with React Native Testing Library (`pnpm test:native`). react-native-web
  can't show it: there, `Platform.OS` is `'web'` and events are the DOM's. Jest
  uses React Native's own preset, so `Platform.OS` is `'ios'`, and Skia's Jest
  setup, which draws with CanvasKit. Import RNTL from
  `@testing-library/react-native/pure`: its main entry adds Jest matcher types
  that clash with jest-dom's in the Vitest tests. Put a test here only when it
  needs native behaviour; everything else goes in the Vitest project, which is
  faster and shares its setup with the other packages.

`tsconfig.json` points imports of React's types at React 19's too, since Skia
and the other packages don't have them in their own `node_modules`.
