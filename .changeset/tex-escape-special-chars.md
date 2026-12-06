---
'@math-blocks/tex': patch
---

`Tex.print` escapes `&`, `%`, `#` and `$` as `\&`, `\%`, `\#` and `\$`, and `Tex.parse` reads them back as the chars. A matrix cell containing `&` no longer pastes back as extra columns.
