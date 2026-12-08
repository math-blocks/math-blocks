---
'@math-blocks/solver': patch
---

`SolveOptions` has a new `multiplication` option that says how the steps and the answer write the products the solver makes: `'parens'` writes them side by side, e.g. `(3)(4)` and `3(\frac{x}{3})`, and `'cdot'` writes a centred dot wherever side by side would need parentheses, e.g. `3 \cdot 4` and `3 \cdot \frac{x}{3}`. Products that read the same either way, such as `2x` and `3(x + 1)`, and products in the problem as given are left as they are. Without the option nothing changes. The new `MultiplicationStyle` type names the two values.
