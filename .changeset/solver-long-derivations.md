---
"@math-blocks/solver": patch
---

Fix `simplify` throwing "Maximum call stack size exceeded" on expressions that take more than about 1,300 steps, such as `(x+y)^2` multiplied by itself five times. The call stack no longer grows with the number of steps.
