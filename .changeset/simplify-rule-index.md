---
'@math-blocks/solver': patch
---

`simplify` is faster again: at each node it only tries the rules that can rewrite that type of node, instead of all 19. It takes the same steps as before.
