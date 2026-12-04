---
'@math-blocks/typesetter': patch
---

Raise an empty root index's placeholder clear of the surd. The index is raised until its ink clears the surd, but an empty row's placeholder has no glyphs, so it counted as having no ink and could sit on the surd's tick, for example in STIX Two Math. It now counts as the box it's drawn as.
