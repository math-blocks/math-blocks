---
'@math-blocks/react': minor
---

`MathEditor` handles typing, shortcuts, the mouse, cut, paste and `MathKeypad` through the same path as `MathEditorHandle`, so every change is applied to the latest state, recorded in the undo history and passed to `onChange` the same way.

- Breaking: `MathKeypad` takes an `editor` prop, the ref passed to a `MathEditor`, and calls that editor's handle. It used to send fake key events, and `editing` events, to whatever element had focus. A keypad now only changes its own editor, and works whether or not the editor has focus. Like other calls to the handle, it also changes a `readonly` editor, which used to ignore it.
- Breaking: `MathEditor` no longer listens for `editing` and `formatting` events on `window`. Every editor on a page used to react to them. Use the handle instead, e.g. `editorRef.current?.apply({type: 'Color', color})` or `apply({type: 'Cancel'})`.
- `onChange` is now called for every change to the state, including selecting with the mouse, keypad keys and releasing Shift, which didn't call it before. Dragging a selection calls it on each mouse move that changes the selection. Those calls only change `selection`, not `row`, so an app that re-parses or saves in `onChange` can skip them by comparing `row` with the last one it saw. A key that changes nothing no longer calls it.
- Fix: typing right after a handle call, before the editor re-renders, builds on what the call did instead of the state from the last render.
- Typed characters go through `Editor.textToActions`, the same mapping `insert` uses (`-` → `−`, `*` → `·`, brackets pair up). Typing behaves the same.
