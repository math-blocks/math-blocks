---
'@math-blocks/react-native': patch
---

Add `MathProvider`, which goes around the app and shows an on-screen keypad for math that slides up in place of the system keyboard while a `MathEditor` or `MathInput` inside it has the focus. Its tabs hold palettes of keys, numbers and arithmetic first, and its navigation keys move the cursor into, out of and between fractions, superscripts and matrix cells. `MathScrollView` scrolls the focused editor above the keypad, and `MATH_KEYPAD_STYLES` has its light and dark looks.
