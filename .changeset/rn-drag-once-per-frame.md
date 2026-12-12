---
'@math-blocks/react-native': patch
---

`MathEditor` acts on at most one move a frame of a drag that moves the cursor, selects, or moves a selection handle: the first move in a frame at once, and the last when the frame ends. When moves come faster than the editor can draw, they no longer queue up. Its gestures also keep the same config from render to render, so gesture-handler doesn't set them up again each time a drag moves the cursor.
