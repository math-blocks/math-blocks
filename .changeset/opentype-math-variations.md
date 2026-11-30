---
'@math-blocks/opentype': patch
---

Read the MATH table's top accent attachments and math kerns, and keep the variation indices of MATH values in variable fonts. `MathValueRecord` gains an optional `variationIndex`, `Font.math` gains `constantRecords`, and `Font.math.glyphInfo` gains `getTopAccentAttachment` and `getKernInfo`.
