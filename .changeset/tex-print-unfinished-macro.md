---
'@math-blocks/tex': patch
---

`Tex.print` prints a command that's still being typed in `MathEditor` with its backslash, e.g. `x=-b\pm` instead of `x=-bpm`. A command whose name is still empty prints nothing.
