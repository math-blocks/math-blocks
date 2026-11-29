---
'@math-blocks/opentype': patch
---

Fix the glyph names that `getGlyph` returns. The table of CFF standard strings was incomplete and had typos, so many glyphs whose names are standard strings got a wrong name or `undefined` (e.g. `hypen` instead of `hyphen`, `undefined` instead of `plus`). GID 0 is now named `.notdef` instead of `''`.
