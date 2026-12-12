---
'@math-blocks/react-native': patch
---

`MathEditor` and `MathInput` scroll math that's wider than the editor while a drag that moves the cursor, selects, or drags a selection handle holds near the editor's left or right edge, faster the nearer it is, and the cursor or the selection's end follows. While a drag moves the cursor, the math no longer jumps to keep the cursor away from the edge.
