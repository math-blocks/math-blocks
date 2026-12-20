---
'@math-blocks/editor': patch
---

`parse` reads `°`, and a superscript `∘` on its own, as degrees, so `30°` and `\sin 30°` parse to a `Quantity` node in degrees. `°` binds as tightly as an exponent, so `2x°` is `2·(x°)` and `-30°` is `-(30°)`. `print` prints a `Quantity` node back with a `°`.
