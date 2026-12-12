---
'@math-blocks/react-native': patch
---

`MathProvider` draws a layer above its children and below the keypad, for what an editor shows outside its own bounds, such as selection handles. It lets touches through wherever it draws nothing.
