---
'@math-blocks/typesetter': patch
---

Place a root's surd the same way at every font size. The gap between the radicand and the rule was a fixed 6 pixels, so the bottom of the surd sat higher than the descenders at small font sizes and well below them at large ones. The gap now comes from the font's `RadicalVerticalGap`, and when the surd is taller than it needs to be, the excess is split evenly between the gap and the space below the radicand, as TeX and MathML Core do.
