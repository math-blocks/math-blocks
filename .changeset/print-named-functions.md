---
'@math-blocks/editor': patch
---

`print` writes trig, inverse trig, hyperbolic and `ln` nodes, e.g. `\sin x`, `\sin(2x)`, `\sin^2 x` and `(\sin x)y`, so that they parse back to the same nodes.
