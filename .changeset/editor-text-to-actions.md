---
'@math-blocks/editor': patch
---

New `textToActions(text)`: the actions that insert `text` at the cursor, the way typing it would ([#950](https://github.com/math-blocks/math-blocks/issues/950)). `-` becomes a minus sign, `*` a centered dot and brackets `Parens` actions. `/`, `^`, `_` and `\` are inserted as they are, and whitespace is skipped.
