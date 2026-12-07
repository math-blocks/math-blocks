---
'@math-blocks/solver': patch
---

`solveLinear` now runs as a strategy on the rewrite engine: simplify both sides, move terms to one side and isolate the variable are phases built from rules. It takes the same steps as before.
