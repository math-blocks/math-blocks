---
'@math-blocks/react-native': patch
---

react-native: keep the JavaScript thread responsive while the loupe shows. A move of the finger renders only the loupe, rather than the whole `MathEditor`; an action that leaves the selection where it was no longer makes a new state; `MathEditor` typesets and draws its math again only when it changes, the loupe draws a picture of the math made once per change, and the loupe and handles no longer render `MathProvider` and its keypad again as they move.
