---
'@math-blocks/typesetter': patch
---

Place a root's degree by measuring `RadicalDegreeBottomRaisePercent` from the bottom of the surd, as a percentage of the surd's height plus depth, as the OpenType spec, MathML Core and TeX do. `RadicalDegreeAlgorithm.OpenType` measured it from the surd's baseline as a percentage of its height alone, which put the degree too high. `radicalDegreeAlgorithm` no longer changes the layout.
