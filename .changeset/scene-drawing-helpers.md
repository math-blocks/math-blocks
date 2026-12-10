---
'@math-blocks/typesetter': patch
---

Export the arithmetic a renderer needs to draw a scene from `SceneGraph`, so the SVG renderer and other renderers, such as a React Native one, draw the same thing: `getSceneOffset`, `getSceneSize` and `CURSOR_WIDTH`, the glyph stroke widths (`getStroke` and `getStrokeInFontUnits`), the box and "?" drawn for a glyph the font couldn't provide (`getPlaceholderGlyphGeometry`), a walk over a scene's distinct glyphs (`forEachGlyph`), and the default colors of the placeholders in empty rows (`PLACEHOLDER_COLORS`).
