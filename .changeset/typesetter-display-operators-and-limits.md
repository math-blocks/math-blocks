---
'@math-blocks/typesetter': patch
---

Draw large operators at their display size in display style, and place their limits with the font's limit constants.

- **Size:** in display style, a large operator with limits, such as ∑, ∏ or ∫, now uses the smallest of its size variants that's at least the font's `DisplayOperatorMinHeight` tall, or its largest variant if none is, as the OpenType MATH spec says. ∑ and ∏ used to keep their base glyph, about 30–40% shorter than in TeX. ∫ always used its second variant, which in the TeX Gyre fonts is barely taller than the base glyph.
- **Limits:** the limits above and below an operator used to be a fixed 6 and 4 pixels from it, whatever the font and font size. They're now placed with the font's `UpperLimitGapMin`, `UpperLimitBaselineRiseMin`, `LowerLimitGapMin` and `LowerLimitBaselineDropMin`, so they scale with the font size. The gaps are measured from the limits' ink, so the limits are in the same place in static and dynamic mode.
- **Ids:** a display-style ∫ glyph now gets its node's id, as ∑ and ∏ already did.
