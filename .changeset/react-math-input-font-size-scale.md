---
'@math-blocks/react': patch
---

`MathInput`'s padding and minimum height now scale with a custom `fontSize`, in proportion to the size's own font size, so larger or smaller math keeps the size's proportions. For example, `size="small"` with `fontSize={32}` has twice small's padding and minimum height. Without `fontSize`, the sizes are unchanged, and `--math-input-padding` and `--math-input-min-height` still override the scaled values.
