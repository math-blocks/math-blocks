---
'@math-blocks/react': minor
---

`MathEditor` scrolls math that's wider than the editor and keeps the cursor in view ([#904](https://github.com/math-blocks/math-blocks/issues/904)).

- New `overflow` prop, `'scroll' | 'visible'`. With `'scroll'`, the default, the editor is no wider than its container and its math scrolls sideways inside it. After every change (typing, moving the cursor, selecting, undo, or a new `row`), and when the editor gets narrower or wider, it scrolls just enough to keep the cursor, or the moving end (focus) of a selection, in view, with half an em of space beside it. The math can also be scrolled with a trackpad, Shift + mouse wheel, a scrollbar or a swipe, which doesn't move the cursor. `'visible'` keeps the old behaviour: the editor grows to fit its math, even past its container.
- New `onCursorMove(rect)` prop, called after rendering whenever the state changes or the cursor moves, with the cursor's box in the viewport (a `CursorRect`, also exported). Apps that scroll a container of their own, with `overflow: 'visible'`, can use it instead of looking for the cursor in the editor's markup.

Breaking: an editor whose math is wider than its container used to draw past it, over whatever was beside it, and now scrolls instead. With `overflow: 'scroll'` the editor's box uses `box-sizing: border-box`, `max-width: 100%` and `min-width: 0`, so a `width` given in `style` or `className` now includes its border and padding, and the editor can shrink in a flex or grid layout. These rules have no specificity, so a `max-width` (or `min-width` or `box-sizing`) from `style` or a `className` class overrides them, whatever order the stylesheets load in. Pass `overflow="visible"` to keep the old layout. The math's `<svg>` is now inside a `<div>`, the scroll container, rather than directly inside the editor's box.
