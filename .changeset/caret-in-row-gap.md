---
'@math-blocks/editor': patch
---

A click or drag that lands on a row where none of its children are, such as just inside a delimiter, puts the cursor at that end of the row. Before, the cursor went to an invalid spot and the delimited content disappeared until it moved.
