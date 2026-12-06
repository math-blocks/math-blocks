---
'@math-blocks/tex': patch
---

`Tex.print` keeps colours and cancel strikes: a run of chars with the same colour prints as one `\textcolor{red}{…}` group, and a run with the same cancel id as one `\cancel{…}`. `Tex.parse` reads `\textcolor`, `\color` (with an argument, or colouring the rest of its group), `\textcolor[HTML]{…}`, `[RGB]`, `[rgb]` and `[gray]` (a colour in another model is left out), and `\cancel` back into the chars' style, so copying and pasting math keeps both. `\bcancel` and `\xcancel` are read as `\cancel`, since the editor draws only one kind of strike.
