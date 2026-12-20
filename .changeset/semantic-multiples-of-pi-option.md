---
"@math-blocks/semantic": patch
---

`util.getAngleUnit` takes an optional `{multiplesOfPi}` option. It's `'radian'` by default, which reads a multiple of π such as `3π/2` as an angle in radians. `'number'` reads it as a plain number with no unit, for problems such as the area `9π` of a circle or the circumference `2πr`.
