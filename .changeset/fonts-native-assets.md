---
'@math-blocks/fonts': patch
---

Add React Native entries, one per font, e.g. `@math-blocks/fonts/native/stix-two-math`. Each imports that font's subsets by literal paths, which Metro needs to bundle them, and exports them by glyph group, e.g. `stixTwoMath.base`. An app bundles only the fonts it imports. The main entry doesn't change, so web bundlers never see the `.woff` imports.
