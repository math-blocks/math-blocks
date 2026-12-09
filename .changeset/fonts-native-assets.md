---
'@math-blocks/fonts': patch
---

Add a `@math-blocks/fonts/native` entry for React Native. Its `FONT_ASSETS` imports every subset by a literal path, which Metro needs to bundle them, keyed by font folder and glyph group, e.g. `FONT_ASSETS['stix-two-math'].base`. The main entry doesn't change, so web bundlers never see the `.woff` imports.
