---
'@math-blocks/editor': minor
---

Fix inserting a matrix deleting the node after the cursor. `SelectionUtils.replaceSelection` now treats the end of the selection as exclusive, like the rest of the editor: a collapsed selection inserts the new node at the cursor instead of replacing the node after it, and a range replaces only the selected nodes.
