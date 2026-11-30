---
'@math-blocks/editor': patch
---

New `textToActions(text)`: the actions that insert `text` at the cursor, the way typing it would, and `charToAction(char)` for a single character ([#950](https://github.com/math-blocks/math-blocks/issues/950)). `-` becomes a minus sign, `*` a centered dot and brackets `Parens` actions. `\` starts a command and whitespace becomes a `Space` action, which finishes it, so `\pm ` inserts ± with the macros `MathEditor` uses. `/`, `^` and `_` are inserted as they are.
