---
'@math-blocks/typesetter': patch
---

Draw the selection highlight in `scene.selection` as a single rectangle per selected row, instead of one rectangle per selected node. The rectangle covers every selected node, including sub/superscripts and fractions, and is never shorter than the cursor. This removes the gaps between the old rectangles and fixes the highlight not covering subscripts and superscripts.
