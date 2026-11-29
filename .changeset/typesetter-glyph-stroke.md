---
'@math-blocks/typesetter': patch
---

`Context` has a new `glyphStrokeWidth` option, the width of a stroke drawn around each glyph's outline as a fraction of the em, to make thin fonts such as Latin Modern Math look bolder. The layout makes room for the stroke: each glyph's advance and ink width grow by the stroke, its height and depth grow by half of it, and fraction bars, radical overbars, table rules and cancel lines thicken by it to match. The cursor, and the minimum height of rows while editing, grow by half the stroke at the top and at the bottom. `SceneGraph.processBox` takes a matching `glyphStrokeWidth` option. Glyphs that get a stroke have a new `strokeWidth` field. It defaults to 0, which changes nothing.

A cancel line that ends partway through a row is now as thick as a fraction bar, like one that runs to the end of the row, instead of a fixed 5px.
