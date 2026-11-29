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
