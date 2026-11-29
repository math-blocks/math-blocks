---
'@math-blocks/opentype': patch
---

`parse` no longer throws `Invalid coverageFormat` on fonts whose MATH table has a NULL (0) offset for an optional subtable, such as Lete Sans Math Bold, Luciole Math Bold, Concrete Math Bold and XITS Math Bold. A NULL vertical or horizontal variants Coverage offset now means no glyph has constructions in that direction, a NULL ExtendedShapeCoverage offset means no glyph is an extended shape, and a NULL MathItalicsCorrectionInfo offset means no glyph has an italic correction. NULL MathGlyphInfo and MathVariants offsets in the MATH header are read as empty tables too.
