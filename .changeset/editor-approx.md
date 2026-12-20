---
'@math-blocks/editor': patch
---

`parse` reads `≈` (`\approx`) as an `ApproximatelyEquals` relation, instead of throwing that it isn't supported, and `print` writes that relation with `≈`.
