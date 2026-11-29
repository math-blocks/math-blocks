---
'@math-blocks/typesetter': patch
---

Build delimiters and radical signs from the font's glyph assembly when content is taller than their largest size variant, following the OpenType MATH spec. Before, they stopped at the largest variant, so a tall radicand stuck out below its radical sign (most noticeably in Pennstander Math) and tall content stuck out of its parentheses, brackets and matrix delimiters. A root's degree is also kept clear of an assembled radical sign. A pending assembled delimiter is marked pending as a whole: `VBox` and the scene graph's `Group` have a new optional `pending` field. Matrix delimiters are no longer sized with the radical sign's allowance for the gap and rule above a radicand, so they're as tall as the matrix instead of slightly taller.
