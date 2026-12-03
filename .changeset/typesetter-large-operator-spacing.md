---
'@math-blocks/typesetter': patch
---

Put a thin space after a large operator, such as ∑, ∏ or ∫, as TeX does after an Op atom. The space is 3mu, 1/6 of an em, before a letter, a number, another large operator or a unary sign, in every style, and before a fraction, a delimited group or a matrix with delimiters, except in script styles. There's no space before an opening or closing delimiter or punctuation, and a relation, such as `=`, keeps the space it already had. This applies to large operators with limits, in display and text style, and to ones without, such as TeX's `\sum x` or `\sum_i x`, where the space goes after the scripts. A `+` or `−` right after a large operator without limits is now unary, as it already was after one with limits.
