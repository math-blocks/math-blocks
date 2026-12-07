---
'@math-blocks/typesetter': patch
---

Draw a cancel strike in the colour of the math it crosses, as `\textcolor{red}{\cancel{x}}` does in TeX. When that math has more than one colour, the strike keeps the default colour. A new `cancelColor` option to `typeset` draws every strike in one colour instead.
