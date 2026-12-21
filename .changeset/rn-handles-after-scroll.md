---
'@math-blocks/react-native': patch
---

On iOS and Android, a `MathInput` or `MathEditor`'s selection handles stay over the selection after the math scrolls while they're hidden. Before, handles shown again after that were drawn where the math was when they last hid.
