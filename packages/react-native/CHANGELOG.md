# @math-blocks/react-native

## 0.1.3

### Patch Changes

- 1377e41: `MathEditor` typesets its math with `useEditorScene` from `@math-blocks/react-common`, the same hook as the web editor. Font variations written inline in the props no longer typeset the math again on every render.
- 8daeb37: `drawScene`, `drawSceneOnCanvas` and `drawSceneToPicture` no longer draw a line whose stroke is `'none'`. They used to draw it in black, and the SVG renderer draws nothing. They also pick colors with the shared `SceneGraph` paint helpers from `@math-blocks/typesetter`.
- d4dfa1e: `drawScene`, `drawSceneOnCanvas` and `drawSceneToPicture` draw glyphs and empty-row placeholders with the shared `SceneGraph` helpers from `@math-blocks/typesetter`. What they draw doesn't change.
- Updated dependencies
  - @math-blocks/editor@0.3.2
  - @math-blocks/react-common@0.0.3
  - @math-blocks/tex@0.5.0
  - @math-blocks/typesetter@0.2.4

## 0.1.2

### Patch Changes

- d6d4181: `MathInput` draws its selection and its empty rows' placeholders in its color scheme's colors, so they no longer stay light in a dark color scheme. `MATH_INPUT_COLORS` has a new `selection` color for each scheme.
- 1aaa871: The loupe's card can be colored with the new `loupeColor` prop on `MathInput`, which defaults to the color scheme's background, so light math in a dark color scheme no longer shows on a white card.
- f54d657: `MathProvider` makes room for the keypad only once it has slid in, and gives the room back as soon as it starts to slide out, so no black or white band shows between the app and the moving keypad.

## 0.1.1

### Patch Changes

- f5ecfba: When there isn't room above the editor for the loupe, it zooms out, down to 1×, to fit all of the math there, and goes beside the finger if it still doesn't fit, instead of cutting off tall math such as a fraction in a short card.
- 88b3a06: Export `drawSceneOnCanvas`, `drawSceneToPicture` and `useScenePicture`, for drawing typeset math with Skia's canvas calls as part of a picture of your own, such as a diagram with several math labels.
- 7a13f4c: `MathView` takes an `onLayoutMetrics` callback, which reports the math's width, height and baseline, so that a parent can line it up with the text around it. `useMathScene` returns the baseline too.
- 31b397e: Add `useMathScene`, which typesets math the way `MathView` does, from the same props, for drawing it in a Skia drawing of your own. `MathView` uses it, and only typesets again when the math or one of its typesetting props changes. `typesetMath` is re-exported from `@math-blocks/react-common`.
- Updated dependencies
  - @math-blocks/react-common@0.0.2
  - @math-blocks/typesetter@0.2.3

## 0.1.0

### Minor Changes

- 5449418: `MathProvider`'s keypad gets a layout for a phone turned sideways: three
  wider, shorter rows of keys instead of five, so that it leaves more of the
  screen for the app, and it scrolls the focused editor above the keypad again
  when the screen turns. The left and right `insets` keep the keys clear
  of a notch. Upright, the navigation keys move from the bottom row into
  two columns beside the palette. Undo and redo keys replace the previous and
  next slot keys, a new trigonometry tab has θ, π, sec, csc, cot and the
  inverse and hyperbolic functions, and the calculus tab gains 𝑒.
  `MathKeypadStyle` has new `landscapeKeyHeight` and `landscapeMaxWidth`
  fields.
- 635f545: `MathInput` recognize taps, double taps and long press then drag with react-native-gesture-handler instead of React Native's gesture responder system, so they share touches with scroll views natively. `react-native-gesture-handler` 3.3 or later is now a peer dependency: install it with `npx expo install react-native-gesture-handler` in an Expo app. The editors wrap themselves in a `GestureHandlerRootView`, so apps don't need to add one.

### Patch Changes

- de25904: Add `loadMathFont` in a new `@math-blocks/react-native/expo` entry, which
  loads a math font in an Expo app from the subsets in
  `@math-blocks/fonts/native`. `expo` and `expo-asset` are optional peer
  dependencies, needed only by this entry.
- 01962e8: Add math editing drawn with React Native Skia. The editor inside `MathInput`
  takes keys from a hidden `TextInput`, edits with the same reducer and key
  mapping as the web editor, and gives a `MathInputHandle` through the input's
  `ref`.
- 98c4236: Add `MathView`, which typesets math and draws it with React Native Skia,
  and `drawScene`, which returns the Skia elements that draw a typeset scene.
- fc7731f: `MathInput` acts on at most one move a frame of a drag that moves the cursor, selects, or moves a selection handle: the first move in a frame at once, and the last when the frame ends. When moves come faster than the editor can draw, they no longer queue up. Its gestures also keep the same config from render to render, so gesture-handler doesn't set them up again each time a drag moves the cursor.
- fe7fa60: `drawScene` draws the scene as one picture, recorded with Skia's canvas calls, rather than as an element for each glyph, which is several times quicker. It records the picture again only when the scene or one of the options changes, and disposes of the old one. `MathView` and the keypad's key images draw with it. It draws exactly as before.
- d8e178e: `MathInput` scroll math that's wider than the editor while a drag that moves the cursor, selects, or drags a selection handle holds near the editor's left or right edge, faster the nearer it is, and the cursor or the selection's end follows. While a drag moves the cursor, the math no longer jumps to keep the cursor away from the edge.
- 2f400ae: `MathView`, `MathInput` follow the system text size, as `Text` does, and take `Text`'s `allowFontScaling` and `maxFontSizeMultiplier` props. `MathInput` is sized with `fontSize` (22 by default) in place of the `size` prop, and its padding, minimum height and corner radius grow with it. `MathInputSize` is gone.
- f153dee: react-native: the selection handles are drawn with the math, and moved with its scroll offset on the UI thread, so they no longer lag behind the math when it, or the page around the editor, scrolls. Their touch targets stay in the `MathProvider`'s overlay.
- 404aa93: react-native: keep the JavaScript thread responsive while the loupe shows. A move of the finger renders only the loupe, rather than the whole `MathInput`; an action that leaves the selection where it was no longer makes a new state; the editor typesets and draws its math again only when it changes, the loupe draws a picture of the math made once per change, and the loupe and handles no longer render `MathProvider` and its keypad again as they move.
- 404aa93: The loupe is bigger, and magnifies more: it shows the math at about 40 pt, between 1.25 and 2.5 times the editor's own size. The zoom now comes from the editor's font size, so it stays the same when the caret goes into or out of a superscript or subscript, rather than jumping. A long press near the caret that stays still now selects, as a long press anywhere else does, rather than waiting for the finger to move the cursor.
- 92f0c0e: `MathInput` show a loupe above the editor, with the math under the finger magnified, while a finger moves the cursor, drags to select, or drags a selection handle. On a focused editor with nothing selected, a drag that starts on the cursor now moves it straight away, without a long press, instead of scrolling. The loupe is drawn in the `MathProvider`'s overlay, which keeps clear of its top, left and right `insets`. `MathProvider` takes its insets as one `insets` prop, such as `useSafeAreaInsets()` passed as it is, in place of `bottomInset`, `leftInset` and `rightInset`.
- a5df236: Add `MathInput`, which edits math in a box that looks like a text field, with the web `MathInput`'s variants, states, placeholder and suffix. Its built-in colors are exported as `MATH_INPUT_COLORS`. Its `disabled` prop stops the math from being focused, edited or selected.
- 1db948e: Add `MathProvider`, which goes around the app and shows an on-screen keypad for math that slides up in place of the system keyboard while a `MathInput` inside it has the focus. Its tabs hold palettes of keys, numbers and arithmetic first, and its navigation keys move the cursor into, out of and between fractions, superscripts and matrix cells. `MathScrollView` scrolls the focused editor above the keypad, and `MATH_KEYPAD_STYLES` has its light and dark looks.
- 98c4236: Rename `MathRenderer` to `MathView` (and `MathRendererProps` to `MathViewProps`), which reads like React Native's `View` and `Text` without shadowing the global `Math`. Stop exporting `MathEditor` and `MathEditorProps`: use `MathInput`, with `unstyled` for math edited without the input's box. `MathInput` now takes the editor's other props (`renderMode`, `radicalDegreeAlgorithm`, `glyphStrokeWidth`, `fontVariations`, `selectionColor`, `selectionHandleColor`, `placeholderColors`, `showHitboxes`, `onCursorMove` and `onMissingGlyph`), and its ref's type is exported as `MathInputHandle` in place of `MathEditorHandle`. `MathView`'s and `MathInput`'s `row` prop is now `math`, which says what it holds, and `MathInput`'s `readOnly` is now `readonly`, as on `MathEditor` and in TypeScript.
- 40b4a34: `MathProvider` draws a layer above its children and below the keypad, for what an editor shows outside its own bounds, such as selection handles. It lets touches through wherever it draws nothing.
- fc7731f: `MathInput` records its math as one picture with Skia's canvas calls, rather than rendering `drawScene`'s elements, and its loupe draws that same picture rather than making its own. Moving the cursor or a selection handle over long math does much less work on the JavaScript thread. It draws exactly as before.
- 7fd70f6: `MathInput` scrolls sideways when the math is wider than the editor, and keeps the cursor in view after each change and when the editor's width changes. On iOS and Android, a swipe scrolls without moving the cursor, and a long press, then a drag, selects. On the web, a mouse drag still selects straight away.
- 12528af: `MathInput` shows a handle at each end of a selection made by touch, a long press then a drag or a double tap, and the user can drag either handle to move that end. The handles are drawn in the overlay of the `MathProvider` around the editor. A new `selectionHandleColor` prop sets their color.
- a7102b8: `MathInput` takes touches on the math: a tap focuses it and puts the cursor where it was tapped, a drag on a focused editor selects, and a double tap selects all of the math. On the web, the mouse does the same. A drag on an editor without the focus is left to a scroll view around it.
- Updated dependencies
  - @math-blocks/editor@0.3.1
  - @math-blocks/typesetter@0.2.2
  - @math-blocks/opentype@0.3.1
  - @math-blocks/react-common@0.0.1
  - @math-blocks/tex@0.4.1
