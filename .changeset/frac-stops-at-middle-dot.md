---
'@math-blocks/editor': patch
---

`isOperator` now includes the middle dot `·` (U+00B7) that typing `*` inserts, like `⋅` (`\cdot`) and `×` (`\times`). Typing `/` after a product written with `*`, such as `1*5`, takes only the factor after the last `·` as the numerator, and the typesetter puts the same space around `·` as around `⋅`.
