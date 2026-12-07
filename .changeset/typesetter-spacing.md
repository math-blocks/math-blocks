---
'@math-blocks/typesetter': patch
---

Draw a Unicode spacing char, such as U+2009 thin space or U+2003 em space, as empty space of its width at the current font size, instead of looking it up in the font. A no-break space is as wide as the font's space. Spaces don't change how the atoms around them are spaced, so the minus in `x=\,-1` is still unary, and `glyphGroupsForRow` asks for no glyph groups for them.
