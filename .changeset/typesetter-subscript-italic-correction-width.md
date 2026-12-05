---
'@math-blocks/typesetter': patch
---

Stop leaving empty space after a subscript that's wider than its superscript. The subscript on a glyph with an italic correction, such as an integral sign or an italic f, is shifted left by that correction, but the scripts were as wide as the subscript's box anyway, so they ended with empty space as wide as the correction: up to about 0.6em after an integral with a long lower limit, as in ∫ from x = 0 to 1. The scripts now end where the subscript or the superscript does, whichever is further right.
