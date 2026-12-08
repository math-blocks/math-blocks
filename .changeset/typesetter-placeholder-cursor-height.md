---
'@math-blocks/typesetter': patch
---

Add a `placeholderCursor` option to `typeset` that sets how tall the cursor is in an empty row with a placeholder, such as an empty denominator. With `'full'`, the default, it's as tall as the cursor in a row with content, so it no longer jumps to full height when the first character is typed. With `'inset'`, it stays inside the placeholder's outline, as it did before.
