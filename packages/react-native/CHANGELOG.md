# @math-blocks/react-native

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
- 635f545: `MathEditor` and `MathInput` recognize taps, double taps and long press then drag with react-native-gesture-handler instead of React Native's gesture responder system, so they share touches with scroll views natively. `react-native-gesture-handler` 3.3 or later is now a peer dependency: install it with `npx expo install react-native-gesture-handler` in an Expo app. The editors wrap themselves in a `GestureHandlerRootView`, so apps don't need to add one.

### Patch Changes

- de25904: Add `loadMathFont` in a new `@math-blocks/react-native/expo` entry, which
  loads a math font in an Expo app from the subsets in
  `@math-blocks/fonts/native`. `expo` and `expo-asset` are optional peer
  dependencies, needed only by this entry.
- 01962e8: Add `MathEditor`, an editor for math drawn with React Native Skia. It takes
  keys from a hidden `TextInput`, edits with the same reducer and key mapping as
  the web editor, and gives a `MathEditorHandle` through its `ref`.
- e0d6b88: Add `MathRenderer`, which typesets math and draws it with React Native Skia,
  and `drawScene`, which returns the Skia elements that draw a typeset scene.
- d8e178e: `MathEditor` and `MathInput` scroll math that's wider than the editor while a drag that moves the cursor, selects, or drags a selection handle holds near the editor's left or right edge, faster the nearer it is, and the cursor or the selection's end follows. While a drag moves the cursor, the math no longer jumps to keep the cursor away from the edge.
- 92f0c0e: `MathEditor` and `MathInput` show a loupe above the editor, with the math under the finger magnified, while a finger moves the cursor, drags to select, or drags a selection handle. On a focused editor with nothing selected, a drag that starts on the cursor now moves it straight away, without a long press, instead of scrolling. The loupe is drawn in the `MathProvider`'s overlay, which keeps clear of its top, left and right `insets`. `MathProvider` takes its insets as one `insets` prop, such as `useSafeAreaInsets()` passed as it is, in place of `bottomInset`, `leftInset` and `rightInset`.
- a5df236: Add `MathInput`, a `MathEditor` in a box that looks like a text field, with the web `MathInput`'s sizes, variants, states, placeholder and suffix. Its built-in colors are exported as `MATH_INPUT_COLORS`. `MathEditor` gets a `disabled` prop, which stops it from being focused, edited or selected.
- 1db948e: Add `MathProvider`, which goes around the app and shows an on-screen keypad for math that slides up in place of the system keyboard while a `MathEditor` or `MathInput` inside it has the focus. Its tabs hold palettes of keys, numbers and arithmetic first, and its navigation keys move the cursor into, out of and between fractions, superscripts and matrix cells. `MathScrollView` scrolls the focused editor above the keypad, and `MATH_KEYPAD_STYLES` has its light and dark looks.
- 40b4a34: `MathProvider` draws a layer above its children and below the keypad, for what an editor shows outside its own bounds, such as selection handles. It lets touches through wherever it draws nothing.
- 7fd70f6: `MathEditor` scrolls sideways when the math is wider than the editor, and keeps the cursor in view after each change and when the editor's width changes. On iOS and Android, a swipe scrolls without moving the cursor, and a long press, then a drag, selects. On the web, a mouse drag still selects straight away.
- 12528af: `MathEditor` shows a handle at each end of a selection made by touch, a long press then a drag or a double tap, and the user can drag either handle to move that end. The handles are drawn in the overlay of the `MathProvider` around the editor. A new `selectionHandleColor` prop sets their color.
- a7102b8: `MathEditor` takes touches on the math: a tap focuses it and puts the cursor where it was tapped, a drag on a focused editor selects, and a double tap selects all of the math. On the web, the mouse does the same. A drag on an editor without the focus is left to a scroll view around it.
- Updated dependencies
  - @math-blocks/typesetter@0.2.2
  - @math-blocks/editor@0.3.1
  - @math-blocks/opentype@0.3.1
  - @math-blocks/react-common@0.0.1
  - @math-blocks/tex@0.4.1
