---
'@math-blocks/solver': patch
---

"Simplify multiplication" steps now have substeps: multiplying two negatives is a positive (one for each pair), multiplying a negative by a positive is negative (for a negative left over), and the new `DropMultiplyingByOne` step kind for dropping factors of one. When only one of these applies, the step is that one instead of a "simplify multiplication" step, e.g. `1x -> x` is a "drop multiplying by one" step. The results are the same as before.
