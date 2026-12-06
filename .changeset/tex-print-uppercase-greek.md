---
'@math-blocks/tex': patch
---

`Tex.print` prints uppercase Greek letters as `\Gamma`, `\Delta` and so on instead of as Unicode characters. Greek letters that look like Latin ones, such as Α and ο, have no LaTeX command and are still printed as they are.
