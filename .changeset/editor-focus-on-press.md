---
'@math-blocks/react': patch
---

`MathEditor` takes focus when the mouse is pressed on it, not only on click. Clicking highlighted math in an editor that didn't have focus used to leave focus where it was, because the press removes the highlight and Chromium then fires no click. Typing and pasting went to the previously focused field.
