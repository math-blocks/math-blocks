---
'@math-blocks/opentype': minor
---

`parse()` now returns a variable font at its Regular instance instead of at the font's default location, which is often an extreme of its axes, such as its thinnest weight. It's the named instance called "Regular", else the one whose weight matches the font's `OS/2` weight class, else the default location. Axes left out of `atLocation` take the Regular instance's values. This changes how existing callers draw variable fonts.
