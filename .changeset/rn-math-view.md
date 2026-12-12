---
'@math-blocks/react-native': patch
---

Rename `MathRenderer` to `MathView` (and `MathRendererProps` to `MathViewProps`), which reads like React Native's `View` and `Text` without shadowing the global `Math`. Stop exporting `MathEditor` and `MathEditorProps`: use `MathInput`, with `unstyled` for math edited without the input's box. `MathInput` now takes the editor's other props (`renderMode`, `radicalDegreeAlgorithm`, `glyphStrokeWidth`, `fontVariations`, `selectionColor`, `selectionHandleColor`, `placeholderColors`, `showHitboxes`, `onCursorMove` and `onMissingGlyph`), and its ref's type is exported as `MathInputHandle` in place of `MathEditorHandle`. `MathView`'s and `MathInput`'s `row` prop is now `math`, which says what it holds, and `MathInput`'s `readOnly` is now `readonly`, as on `MathEditor` and in TypeScript.
