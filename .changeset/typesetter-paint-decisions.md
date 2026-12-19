---
'@math-blocks/typesetter': patch
---

Add `SceneGraph` helpers that decide what colors a renderer paints a scene with, so that every renderer paints it the same way. `getPlaceholderPaint(style, state)` returns which `PlaceholderColors` an empty row's placeholder is filled and outlined with. `getGroupColor`, `getGlyphColor`, `getLineColor` and `getRectPaint` resolve a node's own color against the color it inherits, and return null for `'none'`. Also adds the `PlaceholderStyle` (`'solid' | 'dashed'`) and `PlaceholderPaint` types.
