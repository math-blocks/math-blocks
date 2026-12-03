---
'@math-blocks/react': patch
---

`MathEditor` shows a text cursor when the mouse is over it, and a drag to select now follows the mouse outside the editor: moving past the math selects to its start or end, and letting go anywhere ends the drag. Before, letting go outside the editor left the selection following the mouse when it came back. A mouse down on the editor also focuses it straight away, so a drag that ends outside it still leaves it focused. Only the main mouse button selects: a right-click keeps the selection, so Copy in the context menu copies it. `MathEditor` and `MathRenderer` also end a drag when the mouse moves with no button held, so a mouseup the page missed, e.g. after the window lost focus, no longer leaves the selection following the mouse.

`MathInput` shows a text cursor over a read-only input as well, and a drag that starts on its padding now selects from the nearer end of the math.
