---
'@math-blocks/react': patch
---

`MathEditor` takes a `ref`, which gives a `MathEditorHandle` for driving the editor from code, e.g. from an on-screen keypad, a tutorial or a test, without faking key events or moving focus ([#950](https://github.com/math-blocks/math-blocks/issues/950), [#898](https://github.com/math-blocks/math-blocks/issues/898)).

- `apply(actions)` applies one editor action, or several in order, against the latest state, as one update: one undo step and one `onChange` call.
- `run(command)` runs a named command, such as `'moveRight'`, `'extendToEnd'`, `'insertFraction'`, `'selectAll'` or `'undo'`. The commands are the ones keyboard shortcuts run, plus moving one step, deleting backward and forward, and inserting a fraction, square root, subscript or superscript. The new `EditorCommand` type lists them.
- `insert(text)` inserts text at the cursor, as typing it would.
- `getState()` returns the current `row`, cursor and selection, `canUndo()` and `canRedo()` say whether there's anything to undo or redo, and `focus()` and `blur()` focus and blur the editor.

The methods work with or without focus and while the editor is `readonly`. Calls in a row each see the state the previous one left, even before the editor re-renders. The `MathEditorHandle` and `EditorCommand` types are exported. `MathEditor` is now a `forwardRef` component.
