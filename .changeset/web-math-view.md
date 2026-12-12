---
'@math-blocks/react': minor
---

Rename `MathRenderer` to `MathView`, to match `@math-blocks/react-native`. Replace `import { MathRenderer } from '@math-blocks/react'` with `import { MathView } from '@math-blocks/react'`; its behaviour is unchanged.

The `row` prop of `MathView`, `MathEditor` and `MathInput` is now `math`: replace `row={...}` with `math={...}`. `MathInput`'s `readOnly` is now `readonly`, as on `MathEditor`.
