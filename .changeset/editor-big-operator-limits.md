---
'@math-blocks/editor': minor
---

`\sum`, `\prod`, `\int` and `\lim` now insert a `limits` node, with the cursor in its lower limit, instead of a char. The typesetter draws a `limits` node the way TeX draws `\sum_{i=0}^{n}`: large with its limits above and below in display style, and with its limits beside it otherwise. Typing the ∑, ∏ or ∫ char also puts the cursor in the lower limit now.

- `_` and `^` right after a `limits` node, or in one of its empty limits, go to its lower or upper limit, adding an upper limit if it has none. `lim` has no upper limit, so `^` after it is a superscript.
- ArrowUp and ArrowDown move between a `limits` node's limits, instead of throwing.
- `util.isEqual` compares `limits` nodes, which it used to always call unequal.
- Parsing `lim` with an empty lower limit fails with "'lim' needs a subscript of the form 'x→a'".
