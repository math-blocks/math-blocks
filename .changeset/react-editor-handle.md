---
'@math-blocks/react': patch
---

`MathEditor` takes a `ref`, which gives a `MathEditorHandle` for driving the editor from code, e.g. from an on-screen keypad, a tutorial or a test, without faking key events or moving focus ([#950](https://github.com/math-blocks/math-blocks/issues/950), [#898](https://github.com/math-blocks/math-blocks/issues/898)).

- `apply(actions)` applies one editor action, or several in order, against the latest state, as one update: one undo step and one `onChange` call.
- `insert(text)`, `deleteBackward()`, `deleteForward()`, `moveLeft/Right({extend?})`, `moveUp()`, `moveDown()`, `moveToStart/End(scope?, {extend?})`, `exitRow(direction?)`, `select(selection)`, `selectAll()`, `insertFraction()`, `insertSqrt()`, `insertSubscript()`, `insertSuperscript()`, `undo()`, `redo()`, `canUndo()` and `canRedo()` are shorthands for common actions and the undo history. Each returns the new state.
- `getState()` returns the current `row`, cursor and selection, and `focus()` and `blur()` focus and blur the editor.

The methods work with or without focus and while the editor is `readonly`. Calls in a row each see the state the previous one left, even before the editor re-renders. The `MathEditorHandle` and `MoveOptions` types are exported. `MathEditor` is now a `forwardRef` component.
