---
'@math-blocks/solver': patch
---

`distribute` and `collect like terms` steps are now built from small rules, so their substeps come from the rewrite engine. Two fixes come with it: distributing no longer records a "negation is the same as multiplying by negative one" substep for a negation it leaves alone (such as `-x` in `-x + 2(y + 1)`), and the "multiply each term" substep starts from the product as it's written, so an explicit product stays explicit. `simplify multiplication` and `distribute division` are now declarative rules, with the same steps as before.
