---
'@math-blocks/semantic': patch
---

Add a `Quantity` node for a value with a unit of measure, built with `builders.quantity(arg, unit)`, and the `Unit` type for its units. Degrees are the first unit, so `30°` is `(Quantity 30 :unit degree)`. Add `util.isMultipleOfPi`, which tells whether a node is a multiple of π such as `3π/2` or `π/6 + 2kπ`, and `util.getAngleUnit`, which says whether an angle is in degrees or, as a multiple of π, in radians. The serializer and `util.normalize` print `Quantity` nodes.
