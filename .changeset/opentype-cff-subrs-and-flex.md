---
'@math-blocks/opentype': patch
---

`parse` reads more CFF fonts, and `getGlyph` draws glyphs it used to throw on:

- Glyphs whose charstrings call global subroutines (`callgsubr`) used to throw `Unrecognized operator: 29`. The CFF parser now reads the Global Subr INDEX. It also throws `no data for subr = N` for a local subroutine one past the end of the Subrs INDEX, instead of reading past it, and reads an empty INDEX correctly. Both `callsubr` and `callgsubr` now take the subroutine number from the top of the stack and leave the operands below it for the subroutine; `callsubr` used to take the bottom operand.
- Glyphs that use the flex operators (`flex`, `hflex`, `hflex1` and `flex1`) used to throw `Unrecognized operator: 12 …`. Each one is now drawn as two cubic Béziers. In STIX Two Math, this fixes the monospace mathematical alphanumerics (U+1D670–U+1D6A3).
