---
'@math-blocks/react': patch
---

The MathML that `MathRenderer` renders for screen readers gives a Unicode space, such as U+2009 thin space, as an `<mspace>` with its width in em instead of an `<mo>`, so screen readers skip it. Spaces next to each other, such as the two em spaces `\qquad` is read as, are one `<mspace>` as wide as all of them, and a no-break space is an `<mtext>`. The widths come from the same table as the typesetter's. A space between a function name and its argument, as in `\sin\,x`, no longer stops the function application (U+2061) from being added.
