---
'@math-blocks/solver': patch
---

"Simplify multiplication" steps now have substeps: multiplying two negatives is a positive (one for each pair), multiplying a negative by a positive is negative (for a negative left over), and the new `DropMultiplyingByOne` step kind for dropping factors of one. The steps themselves, and their results, are the same as before.
