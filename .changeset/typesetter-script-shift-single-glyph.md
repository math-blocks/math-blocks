---
'@math-blocks/typesetter': patch
---

In dynamic render mode, which the editor uses, put superscripts and subscripts on a single-character base at the same height whatever the character, as TeX does. A superscript sits at the font's `superscriptShiftUp` and a subscript at `subscriptShiftDown`, so `a²` and `b²`, and `a₁` and `g₁`, line up, and typing a different letter no longer moves the script or changes the height of the math. Before, a letter's ascender pushed its superscript up and a descender pushed its subscript down. Static render mode keeps doing that, and in both modes scripts on other bases, such as fractions, delimited groups and large operators like `∫` and `∑`, still clear the base's height and depth.
