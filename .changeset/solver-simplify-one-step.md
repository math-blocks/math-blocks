---
"@math-blocks/solver": minor
---

`simplify` takes one step at a time: after each step it looks for the next one from the bottom of the expression again, and it writes repeated factors as powers (`xx` as `x^2`) only once nothing else applies anywhere. Some step orders change, such as `\frac{x}{2}-\frac{x}{3}` ending with `1x -> x` instead of reducing `\frac{1x}{6}`, and some results change. Powers of one (`3^1`) are now dropped before any other rule sees them. In a solve, a loop of rules now runs until the budget gives up instead of stopping silently after a fixed number of passes.
