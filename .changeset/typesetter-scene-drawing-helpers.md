---
'@math-blocks/typesetter': patch
---

Add more `SceneGraph` helpers for renderers, so that every renderer draws a scene the same way: `getGlyphPlacement(node)` (where and how big to draw a glyph's outline, its stroke in font units and whether it's pending), `getInterpolatedGlyphPath(node)`, `makeGlyphPathCache(convert)` (converts each glyph's outline to a renderer's path type once per font), `getPlaceholderBox(node)` (the rounded box of an empty row's placeholder, a `SceneGraph.Box` with a corner radius),, the `PLACEHOLDER_BORDER_WIDTH` and `PLACEHOLDER_DASH` constants, and the `Box` type, a rectangle in the scene's coordinates, which `CursorBox` and the placeholder boxes are.
