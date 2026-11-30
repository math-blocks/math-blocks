---
'@math-blocks/opentype': minor
---

Add variable-font axes and locations to `Font`: `variationAxes`, `namedInstances`, `location` and `atLocation(location)`, which returns the font with its glyph outlines and advances varied at that location. These are required fields, so code that builds its own `Font` objects needs them too. The code for variable fonts is loaded with a dynamic `import()`, so the build has more than one file.
