---
'@math-blocks/editor': patch
---

New `SetSelection` action: sets the selection, or the cursor, to a given `Selection` ([#950](https://github.com/math-blocks/math-blocks/issues/950)). It returns the same state when either end isn't an offset within a row.
