---
'@math-blocks/solver': patch
---

Nine of `simplify`'s rules are now declarative rules, written as a pattern, a condition and a replacement: dropping `+ 0`, dropping powers of one, multiplying by zero, writing `+ -b` as `- b`, dropping parentheses, dividing by a fraction, multiplying fractions, and multiplying and dividing powers. `simplify` takes the same steps as before.
