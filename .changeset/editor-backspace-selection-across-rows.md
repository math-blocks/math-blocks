---
'@math-blocks/editor': patch
---

Backspace on a selection whose ends are in different rows, e.g. from inside a fraction to outside it, deletes the selected nodes. It used to delete the wrong ones, or nothing.
