---
'@math-blocks/react-native': patch
---

`drawScene` draws the scene as one picture, recorded with Skia's canvas calls, rather than as an element for each glyph, which is several times quicker. It records the picture again only when the scene or one of the options changes, and disposes of the old one. `MathRenderer` and the keypad's key images draw with it. It draws exactly as before.
