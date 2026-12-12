# @math-blocks/react-common

## 0.0.1

### Patch Changes

- 7e496b7: New package with the React code `@math-blocks/react` and `@math-blocks/react-native` share: `FontDataContext`, `useFontData`, `useMissingGlyphs`, and `useEditorState`, an editor's state and undo history with the handle that changes them.
- 404aa93: Add `useReportMissingGlyphs(recorded, onMissingGlyph)` and `addMissingGlyph`, the reporting half of `useMissingGlyphs`, for a component that typesets in a `useMemo` and records missing characters into a map made with the scene. `useMissingGlyphs` now uses them.
- Updated dependencies
  - @math-blocks/editor@0.3.1
  - @math-blocks/opentype@0.3.1
  - @math-blocks/tex@0.4.1
