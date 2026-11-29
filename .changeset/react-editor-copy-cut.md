---
'@math-blocks/react': patch
---

Copying a selection in `MathEditor` puts it on the clipboard as TeX (`text/plain`) and MathML (`text/html`), like `MathRenderer`. Cutting copies the selection and then deletes it.
