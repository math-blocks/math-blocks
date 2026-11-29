---
'@math-blocks/react': patch
---

When a text selection takes in `MathRenderer`'s math, the math's highlight covers the whole SVG, so that it meets the highlight of the text on either side without a gap.
