---
'@math-blocks/tex': minor
---

`parse` reads TeX's spacing commands as the Unicode space of the same width instead of dropping them, so a space in pasted TeX, such as the one in `\int f(x)\,dx`, is kept, and `print` gives it back:

- `\,` and `\thinspace` are U+2009 thin space, `\:`, `\>` and `\medspace` are U+205F medium mathematical space, `\enspace` is U+2002 en space, `\quad` is U+2003 em space, `\qquad` is two em spaces, and `~` and `\ ` are U+00A0 no-break space.
- `\;` and `\thickspace` (5/18 em) have no code point of the same width, so they're read as U+2005 four-per-em space (1/4 em), the closest, which `print` now prints as `\;`.
- `\hspace{…em}` is the space of that width, if there is one, and is left out otherwise.
- `\!`, a negative space, is still left out.

A space is an argument, as it is in TeX, so `\sqrt\, x` is now the root of a thin space followed by x.
