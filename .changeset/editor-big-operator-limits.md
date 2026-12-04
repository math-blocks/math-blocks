---
'@math-blocks/editor': minor
---

`\sum`, `\prod`, `\int` and `\lim` now insert a `limits` node, with the cursor in its lower limit, instead of a char. The typesetter draws a `limits` node the way TeX draws `\sum_{i=0}^{n}`: large with its limits above and below in display style, and with its limits beside it otherwise. Typing the ∑, ∏ or ∫ char also puts the cursor in the lower limit now.

- To fill in the limits, type the lower limit, then press → to go to the upper limit and → again to leave the operator. ArrowUp and ArrowDown also move between them. `_` and `^` work as they do everywhere else.
- ArrowUp and ArrowDown move between a `limits` node's limits, instead of throwing.
- `util.isEqual` compares `limits` nodes, which it used to always call unequal.
- Parsing `lim` with an empty lower limit fails with "'lim' needs a subscript of the form 'x→a'".
