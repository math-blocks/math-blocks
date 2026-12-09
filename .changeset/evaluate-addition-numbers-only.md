---
'@math-blocks/solver': patch
---

Adding the numbers in a sum whose only like terms are numbers, such as `2 - 2 + 7y/3` or `x + 1 + 4`, is an 'evaluate addition' step instead of 'collect like terms'. 'Collect like terms' is now only used when there are like terms with variables to collect, such as `2x + x`.
