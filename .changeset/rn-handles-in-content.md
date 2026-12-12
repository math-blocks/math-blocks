---
'@math-blocks/react-native': patch
---

react-native: the selection handles are drawn with the math, and moved with its scroll offset on the UI thread, so they no longer lag behind the math when it, or the page around the editor, scrolls. Their touch targets stay in the `MathProvider`'s overlay.
