---
'@math-blocks/solver': patch
---

When a step does the same operation to both sides, its `value` is now a fresh copy, and only the terms added to each side are linked to it. The term already in the equation, such as the `y` in `3x − y = 6` before adding `y` to both sides, is no longer part of that group.
