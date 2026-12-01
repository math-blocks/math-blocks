---
'@math-blocks/typesetter': patch
---

Measure glyphs where the font is drawn, not where its `MATH` table describes them. In a variable font drawn away from its default location, accents pick size variants by their real width, and stretched delimiters place their parts by their real height, so that their joints overlap as the font intends. Static fonts are typeset as before.
