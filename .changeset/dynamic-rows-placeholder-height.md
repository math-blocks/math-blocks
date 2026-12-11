---
'@math-blocks/typesetter': patch
---

In `RenderMode.Dynamic` with `emptyRowPlaceholders` on, every row is now at least as tall and deep as an empty row's placeholder, which reaches a little past the cursor. Filling in an empty row, such as an empty superscript or numerator, no longer makes the math about a pixel shorter.
