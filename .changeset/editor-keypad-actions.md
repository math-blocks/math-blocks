---
"@math-blocks/editor": patch
---

New options on three editor actions, for the redesigned `MathKeypad`:

- `InsertMatrix` takes optional `rows` and `columns`, e.g. `{type: 'InsertMatrix', delimiters: 'brackets', rows: 3, columns: 3}`. It still inserts a 2×2 identity matrix when they're left out.
- `Root` takes `index: true` to insert an nth root with an empty index, and puts the cursor in the index. A selection becomes the radicand.
- `Color` takes `color: null` to remove the color from the selection, leaving other styles, such as cancel, as they are.
