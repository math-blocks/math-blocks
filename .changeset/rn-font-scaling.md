---
'@math-blocks/react-native': patch
---

`MathRenderer`, `MathEditor` and `MathInput` follow the system text size, as `Text` does, and take `Text`'s `allowFontScaling` and `maxFontSizeMultiplier` props. `MathInput` is sized with `fontSize` (22 by default) in place of the `size` prop, and its padding, minimum height and corner radius grow with it. `MathInputSize` is gone.
