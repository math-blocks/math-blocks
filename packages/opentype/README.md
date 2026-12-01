# @math-blocks/opentype

Library for parsing OpenType font files that contain a MATH table.

## Variable fonts

`parse()` returns a variable font at its default location, where every axis
is at its `fvar` default.

```ts
const font = await parse(data);
font.variationAxes; // [{ tag: 'wght', name: 'Weight', minValue: 100, … }, …]
font.namedInstances; // [{ name: 'Thin', location: { wght: 100, … } }, …]
font.location; // { wght: 100, MWGT: 0, MLNT: 0 }

const bold = font.atLocation({ wght: 700 });
```

`atLocation` takes user coordinates by axis tag. Axes it leaves out keep the
default location's values. The font it returns draws and measures every glyph
at that location, varies its `MATH` values, and swaps in the glyphs that the
font's `rvrn` feature selects there. Recent locations are cached, so the same
location returns the same font. For a static font, the axes and instances are
empty, and `atLocation` returns the font itself.

The code for variable fonts is loaded with a dynamic `import()` the first time
`parse()` reads one, so bundlers can leave it out of apps that only load
static fonts.
