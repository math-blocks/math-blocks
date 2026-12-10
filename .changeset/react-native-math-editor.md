---
'@math-blocks/react-native': patch
---

Add `MathEditor`, an editor for math drawn with React Native Skia. It takes
keys from a hidden `TextInput`, edits with the same reducer and key mapping as
the web editor, and gives a `MathEditorHandle` through its `ref`.
