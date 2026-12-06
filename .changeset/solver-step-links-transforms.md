---
'@math-blocks/solver': patch
---

Give more steps their own links, and stop steps from putting the same node in more than one place. Distributing (`2(x + y)`, `(6 + y)/3`) and doing the same operation to both sides now give each copy of the factor, denominator or value its own ids, linked to the node it copies. "Collect like terms" links each group of like terms to the term it becomes, so `3x + 2y + x + y` gives two groups. "Compute new coefficients" leaves a coefficient that's already a number as it is, and is left out when there's nothing to compute, so a solution no longer has a step that goes from `3x + 0` to `3x + 0`.
