---
'@math-blocks/typesetter': patch
---

`processBox` and `typeset` skip building the selection layer when there's no selection and no cursor to show. `scene.selection` is then an empty group, positioned like `scene.content`, instead of an empty copy of the content's groups.
