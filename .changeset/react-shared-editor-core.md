---
'@math-blocks/react': patch
---

`MathEditor`, `MathRenderer` and their copy and paste use the key mapping, commands, handle core and clipboard TeX now exported from `@math-blocks/editor` and `@math-blocks/tex`. `MathEditorHandle` and `EditorCommand` are still exported, and behaviour doesn't change.
