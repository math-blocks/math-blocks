---
'@math-blocks/fonts': patch
---

Pennstander Math's subsets no longer include the `BASE` table, which math-blocks doesn't read. Each subset is 112 bytes smaller, and nothing renders differently.
