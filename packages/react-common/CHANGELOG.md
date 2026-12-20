# @math-blocks/react-common

## 0.0.3

### Patch Changes

- 1377e41: Add `useEditorScene`, which typesets an editor's math, with its cursor or selection, the way both `MathEditor`s do, on top of `typesetMath`. It typesets again only when the state or an option's value changes, and reports missing characters after render.
- Updated dependencies
  - @math-blocks/editor@0.3.2
  - @math-blocks/tex@0.5.0
  - @math-blocks/typesetter@0.2.4

## 0.0.2

### Patch Changes

- 7a13f4c: `typesetMath` also returns the math's `baseline`, in pixels from the top of the drawing.
- 31b397e: Add `typesetMath`, which typesets math the way `MathView` does, with the same defaults, and returns the scene, its size and the characters the font can't draw, without reporting them.
- Updated dependencies
  - @math-blocks/typesetter@0.2.3

## 0.0.1

### Patch Changes

- 7e496b7: New package with the React code `@math-blocks/react` and `@math-blocks/react-native` share: `FontDataContext`, `useFontData`, `useMissingGlyphs`, and `useEditorState`, an editor's state and undo history with the handle that changes them.
- 404aa93: Add `useReportMissingGlyphs(recorded, onMissingGlyph)` and `addMissingGlyph`, the reporting half of `useMissingGlyphs`, for a component that typesets in a `useMemo` and records missing characters into a map made with the scene. `useMissingGlyphs` now uses them.
- Updated dependencies
  - @math-blocks/editor@0.3.1
  - @math-blocks/opentype@0.3.1
  - @math-blocks/tex@0.4.1
