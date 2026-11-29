# Test fonts

Small subsets of two variable math fonts with TrueType (`glyf`) outlines, for
the tests in `truetype.test.ts` and the `gvar` tests that build on them.
`↔` is there because its variations use intermediate regions.
fontTools' values for them are written in the tests themselves.

| File | Made from | Glyphs |
| --- | --- | --- |
| `pennstander-math-vf-subset.ttf` | `PennstanderMathVF.ttf` from [juliusross1/Pennstander](https://github.com/juliusross1/Pennstander) at `994a1cd` | `x`, `(`, `)`, `∫`, and their size variants and assembly parts (39) |
| `somerville-math-vf-subset.ttf` | `SomervilleMathVF.ttf` from [juliusross1/Somerville](https://github.com/juliusross1/Somerville) at `06518c0` | `x`, `π`, `9`, `:`, `↔` and the glyphs they're built from (12), including three composite glyphs |

Both keep `fvar`, `avar`, `gvar` and `MATH`. They drop hinting, `GSUB`, `GPOS`,
`GDEF` and the vertical metrics, `fvar`'s named instances, and every `name`
record apart from the copyright, licence, identifying and axis names.

## Axes

An axis's tag says what it is only for the five axes the OpenType spec
registers, which have lower-case tags: `wght` (weight), `wdth` (width),
`opsz` (optical size), `slnt` (slant) and `ital` (italic). They're defined,
with their scales, in the
[design-variation axis tag registry](https://learn.microsoft.com/en-us/typography/opentype/spec/dvaraxisreg).

Tags in capitals are the font designer's own. The font says what they are
only through a display name: each `fvar` axis record has a name ID pointing
at a `name` table entry, which is what font menus show. Neither font
documents its custom axes beyond these names. The notes on what each axis
changes come from which glyphs its `gvar` tuples move, in the full fonts.

The names, ranges and defaults are as each subset's `fvar` and `name`
tables give them, in user units.

### Pennstander Math

| Tag | Name | Range | Default | What it changes |
| --- | --- | --- | --- | --- |
| `wght` | Weight | 100–900 | 100 | Registered. Stroke weight of every glyph. |
| `MWGT` | Math Weight | 0–100 | 0 | Custom. The weight of about 1,000 glyphs, nearly all in the math alphanumeric alphabets (bold, sans-serif bold, bold fraktur and so on, such as 𝗮 and 𝝖) and their script-size variants. The font's `avar` version 2 table also moves it with `wght`: at the default location it's already a quarter of the way along. |
| `MLNT` | Math Slant | −15–0 | 0 | Custom. The slant of the math italic letters (about 700 glyphs, such as 𝘢 and 𝛢), and not of upright glyphs, operators or delimiters. |

### Somerville Math

| Tag | Name | Range | Default | What it changes |
| --- | --- | --- | --- | --- |
| `wdth` | Width | 95–113 | 95 | Registered. |
| `wght` | Weight | 360–900 | 360 | Registered. |
| `MGHT` | Math Weight | 360–900 | 360 | Custom. The weight of the math bold letters (135 glyphs, such as 𝐀 and 𝐚), on the same scale as `wght`. |
| `opsz` | Optical size | 5–1200 | 5 | Registered. The size the design is meant for, in points: higher values have the thin hairlines of a display face. |
| `STYA` | ssty1 | 5–1200 | 5 | Custom. Moves only three glyphs: the first-level script prime (`minute.ssty1`) and two private-use glyphs. Its name matches OpenType's `ssty` feature, which picks glyphs for scripts. |
| `STYB` | ssty2 | 5–1200 | 5 | Custom. The same for second-level scripts: `minute.ssty2` and two private-use glyphs. |
| `ARLN` | Arrow Length | 0–200 | 200 | Custom. The length of about 100 arrows' shafts, such as `↔`'s and `⟶`'s. Its default is its maximum, so arrows only get shorter. Some of its `gvar` tuples use intermediate regions. |
| `ARHD` | Arrow Head | 100–200 | 100 | Custom. The arrowheads of about 70 arrows. |
| `INSL` | Integral Slant | 0–100 | 0 | Custom. The slant of the integral sign `∫` and its size variants and parts (21 glyphs). |

## Licence

Both fonts are under the SIL Open Font License 1.1, whose text is in
[`packages/fonts/licenses/OFL-1.1.txt`](../../../../fonts/licenses/OFL-1.1.txt).
Each subset keeps its font's copyright and licence entries in its `name`
table.

- **Pennstander Math:** Copyright 2020 The Grandstander Project Authors
  (https://github.com/Etcetera-Type-Co/Grandstander). Copyright 2024 Julius
  Ross.
- **Somerville Math:** Copyright 2005–2023 The Playfair Project Authors
  (https://github.com/clauseggers/Playfair).

## Rebuilding

With fontTools from `scripts/requirements.txt`:

```python
from fontTools.ttLib import TTFont
from fontTools import subset

def make(source, text, out):
    font = TTFont(source)
    options = subset.Options()
    options.layout_features = []
    options.drop_tables += ['GSUB', 'GPOS', 'GDEF', 'BASE', 'STAT', 'vhea',
                            'vmtx', 'HVAR', 'MVAR']
    options.hinting = False
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    options.name_languages = [0x409]
    options.notdef_outline = True
    options.glyph_names = True
    subsetter = subset.Subsetter(options)
    subsetter.populate(text=text)
    subsetter.subset(font)
    font['fvar'].instances = []
    axis_names = {axis.axisNameID for axis in font['fvar'].axes}
    font['name'].names = [record for record in font['name'].names
                          if record.nameID < 256 or record.nameID in axis_names]
    font.save(out)

make('PennstanderMathVF.ttf', 'x(∫', 'pennstander-math-vf-subset.ttf')
make('SomervilleMathVF.ttf', 'π9:x↔', 'somerville-math-vf-subset.ttf')
```
