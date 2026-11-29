---
'@math-blocks/typesetter': patch
---

Fix the placement of a root's degree, which was too high. `RadicalDegreeAlgorithm.OpenType`, now the default, follows plain TeX's `\root` macro: it raises the degree's baseline by `RadicalDegreeBottomRaisePercent` of the whole radical's height minus its depth, and adds `RadicalKernBeforeDegree` before the degree. Before, it measured from the surd's baseline by a percentage of the surd's height alone. `RadicalDegreeAlgorithm.MathML` raises the degree from the bottom of the surd by that percentage of the surd's height plus depth, as MathML Core does. If the degree's ink would still overlap the surd, as on small surds in STIX Two Math, the degree is raised just enough to clear the surd's outline.
