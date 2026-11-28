---
'@math-blocks/typesetter': patch
---

A typeset `Scene` has a new `cursor` field, a `SceneGraph.CursorBox` (`x`, `y`, `width` and `height`, in the scene's coordinates). It's the cursor's box, or for a selection, a cursor-sized box at its focus, the end that moves when the selection is extended. It's set whenever the context has a `selection`, whether or not the cursor is drawn, and is `null` otherwise. `MathEditor` uses it to scroll to the cursor.
