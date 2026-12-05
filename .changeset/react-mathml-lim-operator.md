---
'@math-blocks/react': patch
---

In the MathML for screen readers and the clipboard, `lim` with a limit below it is an operator, `<mo>lim</mo>`, instead of an identifier, `<mi>lim</mi>`. That's how TeX-to-MathML converters print it, so screen readers can recognise the limit and read, for example, "the limit as x approaches 0 of x". A crossed-out `lim` keeps its `<mi>`. `lim` without a limits node, such as `\limsup` with a subscript, is still a name.
