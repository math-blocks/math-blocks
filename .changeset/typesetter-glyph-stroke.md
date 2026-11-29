---
'@math-blocks/typesetter': patch
---

`Context` has a new `glyphStrokeWidth` option, the width of a stroke drawn around each glyph's outline as a fraction of the em, to make thin fonts such as Latin Modern Math look bolder. The layout makes room for the stroke: each glyph's advance and ink width grow by the stroke, its height and depth grow by half of it, and fraction bars, radical overbars and table rules thicken by it to match. Glyphs that get a stroke have a new `strokeWidth` field. It defaults to 0, which changes nothing.
