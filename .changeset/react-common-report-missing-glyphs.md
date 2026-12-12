---
'@math-blocks/react-common': patch
---

Add `useReportMissingGlyphs(recorded, onMissingGlyph)` and `addMissingGlyph`, the reporting half of `useMissingGlyphs`, for a component that typesets in a `useMemo` and records missing characters into a map made with the scene. `useMissingGlyphs` now uses them.
