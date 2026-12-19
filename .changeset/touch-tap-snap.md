---
'@math-blocks/react': patch
---

A tap of a finger or a pen on `MathEditor` puts the cursor at the nearest place to it, with `hitTestSceneForTouch`, so a tap a little off an exponent, subscript, numerator or denominator still goes into it. A long press and drag uses it too.
