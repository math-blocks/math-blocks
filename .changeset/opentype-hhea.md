---
'@math-blocks/opentype': patch
---

`Font` has an `hhea` field with the font's horizontal header: its `ascender`, `descender`, `lineGap` and other font-wide horizontal metrics, in font units. The `HheaTable` type is exported. `parse` now reads the `hhea` table, which every OpenType font has, and throws if it's missing.
