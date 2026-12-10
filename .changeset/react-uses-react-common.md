---
'@math-blocks/react': patch
---

`FontDataContext` and `MathEditor`'s state and undo history now come from `@math-blocks/react-common`. `FontDataContext` is still exported from `@math-blocks/react`, so imports don't change.
