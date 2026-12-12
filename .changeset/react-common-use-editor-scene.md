---
'@math-blocks/react-common': patch
---

Add `useEditorScene`, which typesets an editor's math, with its cursor or selection, the way both `MathEditor`s do, on top of `typesetMath`. It typesets again only when the state or an option's value changes, and reports missing characters after render.
