---
'@math-blocks/editor': patch
---

Export the editing behaviour that editor components share, so `@math-blocks/react` and React Native can use the same code: `keyToAction(key, modifiers)` and `keyUpToAction(key)` map key presses to actions from plain values, `runCommand` and the `EditorCommand` type run the named commands that shortcuts use, `createEditorHandle` and `EditorHandleCore` give the platform-independent part of an editor's imperative handle, and `SelectionUtils.getSelectedRow` returns the nodes a selection covers.
