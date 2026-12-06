---
'@math-blocks/solver': patch
---

"Factor variable part of like terms" now links each term's coefficient to its own place in the sum of coefficients, and the terms' variable parts to the one variable part they're factored into, instead of linking each whole term to the new term. For example, `3x − 1y + 1y → 3x + (−1 + 1)y` now has three groups: `1 → −1`, `1 → 1` and `y, y → y`. "Collect like terms" still links whole terms, e.g. `3x, x → 4x`.
