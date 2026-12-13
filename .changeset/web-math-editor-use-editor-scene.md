---
'@math-blocks/react': patch
---

`MathEditor` typesets its math with `useEditorScene` from `@math-blocks/react-common`, the same hook as the React Native editor. It now typesets again only when the state or a prop that changes the layout changes, rather than on every render.
