---
'@math-blocks/typesetter': patch
---

Place a root's surd the same way at every font size. The gap between the radicand and the rule was a fixed 6 pixels, so the bottom of the surd sat higher than the descenders at small font sizes and well below them at large ones. The gap now comes from the font's `RadicalVerticalGap`.

When the surd is taller than the radicand needs, because its size variants can't be interpolated or the radicand is shorter than the smallest one, the excess is split evenly between the gap and the space below the radicand in static mode, as TeX and MathML Core do. In dynamic mode, all of the excess goes into the gap, so the bottom of the surd lines up with the bottom of the cursor, about as deep as a descender, and nested roots all end at the same depth.
