---
'@math-blocks/typesetter': patch
---

Put superscripts and subscripts on a single-character base at the same height whatever the character, as TeX does. A superscript sits at the font's `superscriptShiftUp` and a subscript at `subscriptShiftDown`, so `a²` and `b²`, and `a₁` and `g₁`, line up, and swapping one letter for another while editing no longer changes the height of the math. Before, a letter's ascender pushed its superscript up and a descender pushed its subscript down. Scripts on other bases, such as fractions, delimited groups and large operators like `∫` and `∑`, still clear the base's height and depth.
