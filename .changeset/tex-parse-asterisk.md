---
'@math-blocks/tex': patch
---

`parse` reads `*` as a middle dot (U+00B7), the char that typing `*` in `MathEditor` inserts and that `print` prints as `*`. A typed centred dot now copies and pastes back as a centred dot instead of an asterisk. `\cdot` still parses as the dot operator (U+22C5).
