---
'@math-blocks/editor': patch
---

Fix completing a pending paren when the delimited isn't the first (for a pending left paren) or last (for a pending right paren) node in its row. Nodes beside it were dropped or duplicated, and the cursor ended up in the wrong place.
