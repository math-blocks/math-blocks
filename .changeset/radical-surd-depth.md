---
'@math-blocks/typesetter': patch
---

Place a root's surd the same way at every font size. The gap between the radicand and the rule was a fixed 6 pixels, so the bottom of the surd sat higher than the descenders at small font sizes and well below them at large ones. The gap now comes from the font's `RadicalVerticalGap`.

When the surd is taller than the radicand needs, because its size variants can't be interpolated or the radicand is shorter than the smallest one, the excess is split evenly between the gap and the space below the radicand in static mode, as TeX and MathML Core do. In dynamic mode, all of the excess goes into the gap, so the bottom of the surd lines up with the bottom of the cursor, about as deep as a descender, and nested roots all end at the same depth.

A root's rule now ends where its radicand does. A radicand narrower than 30 pixels, such as `1` or `x` at small font sizes, used to be widened to 30 pixels, which left a gap after it. Only an empty radicand gets a minimum width now, and it's in ems, so it scales with the font size.
