---
'@math-blocks/typesetter': patch
---

Make the placeholder in an empty row, such as an empty denominator, as tall as the cursor instead of as tall as a digit, and draw the cursor inside it at full height. The cursor no longer grows when the first character is typed. Empty rows with placeholders are taller than before, so empty fractions, scripts and root indexes are laid out a little differently.
