---
'@math-blocks/react': patch
---

`MathRenderer` and `MathEditor` take a `glyphStrokeWidth` prop that strokes each glyph's outline in its own colour, as a fraction of the em, to make thin fonts such as Latin Modern Math look bolder. `SceneRenderer` draws the stroke for glyphs the typesetter gave a `strokeWidth`. Pending glyphs are still dimmed evenly, with the fill and stroke composited together. It defaults to 0, which changes nothing.
