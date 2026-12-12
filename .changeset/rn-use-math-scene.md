---
'@math-blocks/react-native': patch
---

Add `useMathScene`, which typesets math the way `MathView` does, from the same props, for drawing it in a Skia drawing of your own. `MathView` uses it, and only typesets again when the math or one of its typesetting props changes. `typesetMath` is re-exported from `@math-blocks/react-common`.
