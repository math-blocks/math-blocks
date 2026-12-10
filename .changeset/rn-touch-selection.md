---
'@math-blocks/react-native': patch
---

`MathEditor` takes touches on the math: a tap focuses it and puts the cursor where it was tapped, a drag on a focused editor selects, and a double tap selects all of the math. On the web, the mouse does the same. A drag on an editor without the focus is left to a scroll view around it.
