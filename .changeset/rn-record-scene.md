---
'@math-blocks/react-native': patch
---

`MathEditor` records its math as one picture with Skia's canvas calls, rather than rendering `drawScene`'s elements, and its loupe draws that same picture rather than making its own. Moving the cursor or a selection handle over long math does much less work on the JavaScript thread. It draws exactly as before.
