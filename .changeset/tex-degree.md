---
'@math-blocks/tex': minor
---

`parse` reads `^\circ` and `^{\circ}` with no subscript as the degree sign `°`, rather than as a superscript `∘`, and reads the `\degree` command as `°`. `print` prints `°` as `^{\circ}`.
