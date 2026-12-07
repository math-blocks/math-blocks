---
'@math-blocks/tex': patch
---

`print` prints a middle dot (U+00B7), the char that typing `*` in `MathEditor` inserts, as `\cdot` instead of `*`. A typed centred dot now copies and pastes back as a centred dot (the dot operator, U+22C5) instead of an asterisk. `parse` still reads `*` as an asterisk, as TeX does.
