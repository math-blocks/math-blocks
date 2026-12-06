---
'@math-blocks/tex': patch
---

A root whose index contains `]` now round-trips: `Tex.print` puts such an index in braces, `\sqrt[{]}]{x}`, and `Tex.parse` reads a braced index as its contents.
