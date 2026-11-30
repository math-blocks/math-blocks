---
'@math-blocks/opentype': minor
---

Draw variable fonts at any location. `Font` gains `variationAxes`, `namedInstances`, `location` and `atLocation(location)`, which returns the font with its glyph outlines, advances and MATH values varied there, and with the glyphs its `rvrn` feature selects swapped in. `combineFonts` supports them too.

`parse()` now returns a variable font at its Regular instance instead of at the font's default location, which changes how existing callers draw variable fonts. The code for variable fonts is loaded with a dynamic `import()`, so the build has more than one file.
