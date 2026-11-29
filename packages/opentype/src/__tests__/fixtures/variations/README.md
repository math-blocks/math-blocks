# Variable font fixtures

The `fvar`, `avar` and `GDEF` tables of two variable math fonts, as raw bytes,
with the values fontTools computes from them in `expected.json`.
`variations.test.ts` compares `@math-blocks/opentype` with those values.

`scripts/variation-fixtures.py` builds this folder; see its docstring to
rebuild it. Don't edit the files by hand.

| Folder | Font | Source | Axes | `avar` |
| --- | --- | --- | --- | --- |
| `pennstander-math-vf` | `PennstanderMathVF.ttf` | [juliusross1/Pennstander](https://github.com/juliusross1/Pennstander) at `994a1cd` | 3 | version 2 |
| `somerville-math-vf` | `SomervilleMathVF.ttf` | [juliusross1/Somerville](https://github.com/juliusross1/Somerville) at `06518c0` | 9 | version 1 |

Both fonts are under the SIL Open Font License 1.1. Each folder has a copy of
its font's `OFL.txt`, with the font's copyright notices.
