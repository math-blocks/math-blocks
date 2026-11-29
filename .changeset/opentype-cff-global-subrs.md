---
'@math-blocks/opentype': patch
---

`parse` now reads CFF fonts that use global subroutines. Glyphs whose charstrings call `callgsubr` used to throw `Unrecognized operator: 29`; `getGlyph` now draws them. The CFF parser also throws `no data for subr = N` for a local subroutine one past the end of the Subrs INDEX, instead of reading past it, and reads an empty INDEX correctly.
