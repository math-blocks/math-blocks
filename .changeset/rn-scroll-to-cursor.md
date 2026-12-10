---
'@math-blocks/react-native': patch
---

`MathEditor` scrolls sideways when the math is wider than the editor, and keeps the cursor in view after each change and when the editor's width changes. On iOS and Android, a swipe scrolls without moving the cursor, and a long press, then a drag, selects. On the web, a mouse drag still selects straight away.
