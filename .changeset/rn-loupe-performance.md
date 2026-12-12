---
'@math-blocks/react-native': patch
---

react-native: keep the JavaScript thread responsive while the loupe shows. `MathEditor` typesets and draws its math again only when it changes, the loupe draws a picture of the math made once per change, and the loupe and handles no longer render `MathProvider` and its keypad again as they move.
