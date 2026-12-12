---
'@math-blocks/react-native': patch
---

Add math editing drawn with React Native Skia. The editor inside `MathInput`
takes keys from a hidden `TextInput`, edits with the same reducer and key
mapping as the web editor, and gives a `MathInputHandle` through the input's
`ref`.
