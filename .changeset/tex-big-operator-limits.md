---
'@math-blocks/tex': minor
---

`parse` turns `\sum`, `\prod`, `\int` and `\lim`, and the `_` and `^` after them, into a `limits` node, the node the editor inserts for them, instead of a char followed by a `subsup` node. The limits can come in either order. `print` prints a `limits` node whose operator is `lim` as `\lim`, and leaves out empty limits, so `\sum` with no limits prints as `\sum` rather than `\sum_{}^{}`.
