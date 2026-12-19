---
'@math-blocks/react': patch
---

`MathKeypad` takes `palettes`, so an app can choose its keys, and `className` and `style`. Adds `KeypadKeys` to make keys, `ALGEBRA_KEYPAD_PALETTE` (digits, x and y, arithmetic, equals, fractions, exponents, parentheses, square roots, arrows and Backspace), `DEFAULT_KEYPAD_PALETTES`, and the `KeypadKey`, `KeypadSection` and `KeypadPalette` types. A key whose glyph group isn't loaded shows its symbol as text instead of a placeholder box, and quick taps on keys no longer zoom the page on a phone.
