---
'@math-blocks/react-native': patch
---

Add `loadMathFont` in a new `@math-blocks/react-native/expo` entry, which
loads a math font in an Expo app from the subsets in
`@math-blocks/fonts/native`. `expo` and `expo-asset` are optional peer
dependencies, needed only by this entry.
