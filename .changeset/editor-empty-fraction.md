---
'@math-blocks/editor': patch
---

`Fraction` with nothing before the cursor to take as the numerator, such as at the start of a row or right after `=`, now inserts an empty fraction and puts the cursor in its numerator ([#950](https://github.com/math-blocks/math-blocks/issues/950)). It used to do nothing.
