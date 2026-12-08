---
"@math-blocks/editor": patch
---

Add a `derivatives` option to `Editor.parse` that reads Leibniz's notation as derivatives: `dy/dx` and `d²y/dx²` become `Derivative` nodes, `∂z/∂x` and `∂²z/∂x∂y` become `PartialDerivative` nodes, and the operator `d/dx` applies to the parentheses after it, or else to the rest of the product. Without it, `d` is still a variable, and `∂` now throws "'∂' isn't supported yet" instead of "Unexpected character".
