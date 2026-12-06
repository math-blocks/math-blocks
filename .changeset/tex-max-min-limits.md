---
'@math-blocks/tex': patch
---

`parse` reads `\max` and `\min` as a `limits` node around the letters of the name, the way it reads `\lim`, so `\max_{x \in S}` puts the condition in the lower limit and the typesetter draws it below the name in display style. `print` prints that node back as `\max_{x \in S}`.
