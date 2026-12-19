---
'@math-blocks/react': patch
---

`MathEditor` shows a loupe, a card above the editor with the math around the cursor magnified, while a finger or a pen drags the cursor or a selection's end, as `@math-blocks/react-native`'s editor does. A drag that starts on the caret of a focused editor now moves the cursor at once instead of scrolling. The new `loupeColor` prop sets the card's color.
