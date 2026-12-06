---
'@math-blocks/tex': patch
---

`parse` keeps the colour from an earlier `\color` when a later one is in a model it can't convert, such as `\color[cmyk]{0,1,1,0}`, instead of dropping the colour from there on.
