---
'@math-blocks/tex': patch
---

`print` prints Unicode spacing chars as TeX: U+2009 as `\,`, U+205F as `\:`, U+2002 as `\enspace`, U+2003 as `\quad`, U+00A0 as `~`, and the others as `\hspace` with their width in em.
