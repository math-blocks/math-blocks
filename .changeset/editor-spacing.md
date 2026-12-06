---
'@math-blocks/editor': patch
---

Add `spacing`, with the Unicode spacing code points a row can hold as chars, such as U+2009 thin space: `spacing.SPACE_WIDTHS` gives each fixed-width space's width in em, `spacing.NO_BREAK_SPACE` is U+00A0, and `spacing.isSpace` tells whether a char is one of them. `parse` still skips them, since spacing doesn't change the meaning of the math.
