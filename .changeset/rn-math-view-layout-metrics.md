---
'@math-blocks/react-native': patch
---

`MathView` takes an `onLayoutMetrics` callback, which reports the math's width, height and baseline, so that a parent can line it up with the text around it. `useMathScene` returns the baseline too.
