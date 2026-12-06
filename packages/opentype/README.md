# @math-blocks/opentype

Library for parsing OpenType font files that contain a MATH table.

## Variable fonts

`parse()` returns a variable font at its Regular instance: the named instance
called "Regular", else the one whose weight matches the font's `OS/2` weight
class, else the font's default location. A font's default location is often
an extreme of its axes, such as its thinnest weight, so it isn't used unless
nothing better is found.

```ts
const font = await parse(data);
font.variationAxes; // [{ tag: 'wght', name: 'Weight', minValue: 100, … }, …]
font.namedInstances; // [{ name: 'Thin', location: { wght: 100, … } }, …]
font.location; // { wght: 400, MWGT: 0, MLNT: -7.5 }

const bold = font.atLocation({ wght: 700 });
```

`atLocation` takes user coordinates by axis tag. Axes it leaves out keep the
Regular instance's values. The font it returns draws and measures every glyph
at that location, varies its `MATH` values, and swaps in the glyphs that the
font's `rvrn` feature selects there. Recent locations are cached, so the same
location returns the same font. For a static font, the axes and instances are
empty, and `atLocation` returns the font itself.

The code for variable fonts is loaded with a dynamic `import()` the first time
`parse()` reads one, so bundlers can leave it out of apps that only load
static fonts.
