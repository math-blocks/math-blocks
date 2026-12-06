---
'@math-blocks/typesetter': patch
---

An empty delimiter, a char whose value is `''`, is typeset as TeX's null delimiter space, so a delimited node or table can have a delimiter on one side only, e.g. `\left.\frac{dy}{dx}\right|` or the `{` of `cases`, and the other side still stretches.
