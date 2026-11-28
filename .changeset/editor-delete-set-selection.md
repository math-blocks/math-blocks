---
'@math-blocks/editor': patch
---

New ways to drive the editor from code, without faking key events ([#950](https://github.com/math-blocks/math-blocks/issues/950)):

- New `Delete` action: deletes forward, like the Delete key. It deletes the selection or the char after the cursor. Before another node, such as a fraction, it moves into it, the way `Backspace` moves into the node before the cursor. At the end of a part of a node, such as a numerator, it removes the node and keeps the contents of its parts, the way `Backspace` does at the start of one.
- New `SetSelection` action: sets the selection, or the cursor, to a given `Selection`. It returns the same state when either end isn't an offset within a row.
- New `textToActions(text)`: the actions that insert `text` at the cursor, the way typing it would. `-` becomes a minus sign, `*` a centered dot and brackets `Parens` actions. `/`, `^`, `_` and `\` are inserted as they are, and whitespace is skipped.
- `Fraction` with nothing before the cursor to take as the numerator, such as at the start of a row or right after `=`, now inserts an empty fraction and puts the cursor in its numerator. It used to do nothing.
