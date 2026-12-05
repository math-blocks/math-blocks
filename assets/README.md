# Fonts

The source files for the fonts in `@math-blocks/fonts`, which
`scripts/subset-fonts.py` builds its subsets from, and fonts that the tests
read. See [`packages/fonts/README.md`](../packages/fonts/README.md) and
[`packages/fonts/LICENSE.md`](../packages/fonts/LICENSE.md) for the fonts the
package ships.

## Variable fonts

Two variable math fonts with TrueType (`glyf`) outlines. The opentype
package's tests read them. They aren't in `packages/fonts/src/fonts.json`
yet, so `scripts/subset-fonts.py` skips them:
[#986](https://github.com/math-blocks/math-blocks/issues/986) replaces
Pennstander Math's static Regular with the variable font, and
[#1028](https://github.com/math-blocks/math-blocks/issues/1028) adds
Somerville Math.

| File | From | Version |
| --- | --- | --- |
| `PennstanderMathVF.ttf` | [juliusross1/Pennstander](https://github.com/juliusross1/Pennstander) at `994a1cd`, `fonts/opentype/` | 0.001 |
| `SomervilleMathVF.ttf` | [juliusross1/Somerville](https://github.com/juliusross1/Somerville) at `06518c0`, `fonts/SomervilleMath/` | 0.001 |

Both are under the SIL Open Font License 1.1, whose text is in
[`packages/fonts/licenses/OFL-1.1.txt`](../packages/fonts/licenses/OFL-1.1.txt),
and each keeps its copyright and licence entries in its `name` table.

- **Pennstander Math:** Copyright 2020 The Grandstander Project Authors
  (https://github.com/Etcetera-Type-Co/Grandstander). Copyright 2024 Julius
  Ross.
- **Somerville Math:** Copyright 2005–2023 The Playfair Project Authors
  (https://github.com/clauseggers/Playfair). Somerville Math is by Julius
  Ross, based on Playfair by Claus Eggers Sørensen.

### Axes

An axis's tag says what it is only for the five axes the OpenType spec
registers, which have lower-case tags: `wght` (weight), `wdth` (width),
`opsz` (optical size), `slnt` (slant) and `ital` (italic). They're defined,
with their scales, in the
[design-variation axis tag registry](https://learn.microsoft.com/en-us/typography/opentype/spec/dvaraxisreg).

Tags in capitals are the font designer's own. The font says what they are
only through a display name: each `fvar` axis record has a name ID pointing
at a `name` table entry, which is what font menus show. Neither font
documents its custom axes beyond these names. The notes on what each axis
changes come from which glyphs its `gvar` tuples move.

The names, ranges and defaults are as each font's `fvar` and `name`
tables give them, in user units.

#### Pennstander Math

| Tag | Name | Range | Default | What it changes |
| --- | --- | --- | --- | --- |
| `wght` | Weight | 100–900 | 100 | Registered. Stroke weight of every glyph. |
| `MWGT` | Math Weight | 0–100 | 0 | Custom. The weight of about 1,000 glyphs, nearly all in the math alphanumeric alphabets (bold, sans-serif bold, bold fraktur and so on, such as 𝗮 and 𝝖) and their script-size variants. The font's `avar` version 2 table also moves it with `wght`: at the default location it's already a quarter of the way along. |
| `MLNT` | Math Slant | −15–0 | 0 | Custom. The slant of the math italic letters (about 700 glyphs, such as 𝘢 and 𝛢), and not of upright glyphs, operators or delimiters. |

#### Somerville Math

| Tag | Name | Range | Default | What it changes |
| --- | --- | --- | --- | --- |
| `wdth` | Width | 95–113 | 95 | Registered. |
| `wght` | Weight | 360–900 | 360 | Registered. |
| `MGHT` | Math Weight | 360–900 | 360 | Custom. The weight of the math bold letters (135 glyphs, such as 𝐀 and 𝐚), on the same scale as `wght`. |
| `opsz` | Optical size | 5–1200 | 5 | Registered, but not on the registry's scale. The registry defines `opsz` in points, and this font doesn't follow it: its named optical sizes run from Micro (5) through Caption (400) and Regular (550) to Display (900) and Needlepoint (1200), as its `STAT` table lists them, so a value isn't a point size. Higher values have the thin hairlines of a display face. |
| `STYA` | ssty1 | 5–1200 | 5 | Custom. Moves only three glyphs: the first-level script prime (`minute.ssty1`) and two private-use glyphs. Its name matches OpenType's `ssty` feature, which picks glyphs for scripts. |
| `STYB` | ssty2 | 5–1200 | 5 | Custom. The same for second-level scripts: `minute.ssty2` and two private-use glyphs. |
| `ARLN` | Arrow Length | 0–200 | 200 | Custom. The length of about 100 arrows' shafts, such as `↔`'s and `⟶`'s. Its default is its maximum, so arrows only get shorter. Some of its `gvar` tuples use intermediate regions. |
| `ARHD` | Arrow Head | 100–200 | 100 | Custom. The arrowheads of about 70 arrows. |
| `INSL` | Integral Slant | 0–100 | 0 | Custom. The slant of the integral sign `∫` and its size variants and parts (21 glyphs). |
