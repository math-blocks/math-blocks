---
'@math-blocks/opentype': minor
---

`parse` reads fonts with TrueType (`glyf`) outlines as well as CFF ones, such as `.ttf` math fonts. Their glyphs' paths use quadratic (`Q`) commands, and their advance widths come from `hmtx`. A variable font is read at its default location.

`Font` has a new `familyName` field, from the font's `name` table (or, failing that, its CFF top DICT). `combineFonts` uses it to check that subsets come from the same font.

Breaking: `Font.cff` is now optional, because fonts with TrueType outlines have no CFF table. Code that reads `font.cff` needs to handle `undefined`, for example with `font.cff?.topDict`. TrueType glyphs' `name` is an empty string.
