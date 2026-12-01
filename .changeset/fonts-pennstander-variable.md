---
'@math-blocks/fonts': minor
---

Pennstander Math now ships as its variable font, with weight (`wght`), math weight (`MWGT`) and math slant (`MLNT`) axes. Its folder (`pennstander-math`) and family name ("MathBlocks Math G") are unchanged, and `@math-blocks/opentype` draws it at its Regular instance by default, with the same advances as before. But its subsets now have TrueType outlines and variation data, they're about twice the size (130 KB in all, up from 66 KB), some glyphs' outlines differ slightly from the old static build's, and its `source` is now `PennstanderMathVF.ttf`.
