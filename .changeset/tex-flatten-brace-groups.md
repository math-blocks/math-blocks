---
'@math-blocks/tex': patch
---

`parse` puts the contents of a brace group into the row around it, so `parse('{-3z-z}')` gives the same row as `parse('-3z-z')` instead of a row nested in a row. The editor can't edit a nested row, so clicking such math in `MathEditor` or `MathInput` hid all of it. A command whose result is several nodes, such as `\textcolor{red}{ab}` or `\mathbb{RC}`, is spliced into the row the same way.
