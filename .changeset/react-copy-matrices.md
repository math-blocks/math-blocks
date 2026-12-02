---
'@math-blocks/react': patch
---

Copying math that contains a matrix from a `MathEditor` or a `MathRenderer` puts the whole matrix on the clipboard as TeX, such as `\begin{bmatrix}a&b\\c&d\end{bmatrix}`, instead of leaving it out. Pasting it into a `MathEditor` gives back the same matrix.
