---
'@math-blocks/editor': patch
---

`Editor.print` prints an `Ellipsis` node instead of throwing. Like amsmath's `\dots`, it's centred dots (⋯) between binary operators and relations, as in `1 + 2 + ⋯ + n`, and low dots (…) anywhere else, as in the list `1, 2, …, n`. A minus sign in front of it, as in `1 − ⋯`, keeps the dots centred and adds no parentheses. `Tex.print` then prints them as `\cdots` and `\ldots`.
