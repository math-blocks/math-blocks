---
'@math-blocks/editor': patch
---

New `Delete` action: deletes forward, like the Delete key ([#950](https://github.com/math-blocks/math-blocks/issues/950)). It deletes the selection or the char after the cursor. Before another node, such as a fraction, it moves into it, the way `Backspace` moves into the node before the cursor. At the end of a part of a node, such as a numerator, it removes the node and keeps the contents of its parts, the way `Backspace` does at the start of one.
