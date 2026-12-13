---
'@math-blocks/react-native': patch
---

`MathEditor` typesets its math with `useEditorScene` from `@math-blocks/react-common`, the same hook as the web editor. Font variations written inline in the props no longer typeset the math again on every render.
