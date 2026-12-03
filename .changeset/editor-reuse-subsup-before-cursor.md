---
'@math-blocks/editor': patch
---

The `Subscript` and `Superscript` actions now reuse a `subsup` node right before the cursor, not only one right after it. Typing `_`, `i=0`, ArrowRight, `^`, `n` gives one `subsup` with both scripts instead of a subscript-only node followed by a superscript-only node. If the node before the cursor doesn't have the requested script yet, it's added and the cursor moves into it. If it already has it, the cursor moves to the end of that script. A `subsup` right after the cursor still takes priority, and the cursor still moves to the start of its script.
