---
'@math-blocks/typesetter': patch
---

Add `hitTestSceneForTouch`, which hit-tests a finger's touch: it puts the cursor at the nearest place it can go, preferring the innermost of places about as near (within `TOUCH_TIE_PX`, also exported), so that a tap a few pixels off a small exponent, subscript, numerator or denominator still lands in it.
