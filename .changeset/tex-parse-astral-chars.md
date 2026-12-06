---
'@math-blocks/tex': patch
---

`Tex.parse` reads a character outside the BMP, such as the math italic 𝑥 that Word and Google Docs copy, as one char instead of splitting it into two broken ones.
