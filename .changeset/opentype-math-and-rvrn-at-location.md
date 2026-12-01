---
'@math-blocks/opentype': patch
---

A variable font's `atLocation` also varies its `MATH` values, through `GDEF`'s item variation store, and swaps in the glyphs its `rvrn` feature selects at that location: in `getGlyphID`, size variants and assembly parts. A swapped-in glyph without a top accent attachment uses the attachment of the glyph it replaces.
