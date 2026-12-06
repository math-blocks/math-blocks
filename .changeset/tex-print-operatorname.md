---
'@math-blocks/tex': patch
---

`Tex.print` prints function names that aren't standard LaTeX commands, such as `rank`, `lcm`, `null`, `sech` and `arcsinh`, as `\operatorname{rank}` and so on, which LaTeX, MathJax and KaTeX all read. `Tex.parse` reads `\operatorname{…}` back into the same char, and a name it doesn't know into its letters.
