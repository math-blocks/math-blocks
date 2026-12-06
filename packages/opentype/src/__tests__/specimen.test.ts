// A glyph specimen of every font in @math-blocks/fonts, as SVG files that
// GitHub shows as images, so that a change to how any shipped font is drawn
// shows up in a pull request's diff: a change to the CFF or MATH parsers, to
// the glyph groups, or to scripts/subset-fonts.py.
//
// The fonts come from packages/fonts/src/fonts.json, so adding a font there
// adds its specimen, __snapshots__/specimen-<folder>.svg. A variable font is
// drawn at the Regular instance parse() gives it.
import { combineFonts } from '../combined-font';
import { glyphGroups } from '../glyph-groups';
import { FONTS, getGlyphID, loadSubset } from '../test-util';
import type { Glyph } from '../tables/cff-types';
import type { Font } from '../types';
import { glyphRowsToSvg } from './glyph-svg';
import type { GlyphRow } from './glyph-svg';

// The same sample characters for every font, one row per kind of character,
// grouped by the glyph group, and so the subset, they come from.
const SAMPLES: readonly {
  readonly group: string;
  readonly label: string;
  readonly chars: string;
}[] = [
  { group: 'base', label: 'digits', chars: '0123456789' },
  { group: 'base', label: 'Latin', chars: 'AGRafgxy' },
  { group: 'base', label: 'math italic', chars: '𝐴𝐺𝑅𝑎𝑓𝑔ℎ𝑥𝑦' },
  { group: 'base', label: 'operators', chars: '+−×÷±⋅/' },
  { group: 'base', label: 'relations', chars: '=≠<≤≥≈∝' },
  { group: 'base', label: 'arrows', chars: '←→↔⇒⇔' },
  { group: 'base', label: 'delimiters', chars: '()[]{}|⌈⌋' },
  { group: 'trig-geometry', label: 'Greek', chars: 'αβγθλπσωΓΔΣΩ' },
  { group: 'trig-geometry', label: 'geometry', chars: '°∠∥⊥≅△' },
  { group: 'calculus', label: 'calculus', chars: '∂∇∑∏∞' },
  { group: 'calculus', label: 'integrals', chars: '∫∬∭∮∯∰∱∲∳' },
  { group: 'linear-algebra', label: 'linear algebra', chars: '‖∘⊕⊗⊤⋮⋱⟨⟩' },
  { group: 'sets-logic', label: 'number sets', chars: 'ℕℤℚℝℂℍℙ' },
  { group: 'sets-logic', label: 'sets and logic', chars: '∀∃∄∅∈∉∪∩⊂⊆¬' },
];

// Characters whose MATH size variants and assembly parts are drawn, which
// is where most of a font's bytes, and of its bugs, are.
const CONSTRUCTIONS = ['(', '{', '√', '∫'];

const hex = (char: string): string =>
  'U+' +
  (char.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, '0');

// A row of the characters the font can draw. The ones it can't are left
// out, and the label lists their code points.
const sampleRow = (
  font: Font,
  { group, label, chars }: (typeof SAMPLES)[number],
): GlyphRow => {
  const glyphs: Glyph[] = [];
  const missing: string[] = [];
  for (const char of chars) {
    const glyphID = getGlyphID(font, char.codePointAt(0) as number);
    if (glyphID === null) {
      missing.push(hex(char));
    } else {
      glyphs.push(font.getGlyph(glyphID));
    }
  }
  return {
    label:
      `${group}: ${label}` +
      (missing.length > 0 ? ` (no ${missing.join(' ')})` : ''),
    glyphs,
  };
};

// Rows for a character's vertical size variants and assembly parts, or a
// row saying it has neither.
const constructionRows = (font: Font, char: string): GlyphRow[] => {
  const glyphID = getGlyphID(font, char.codePointAt(0) as number);
  if (glyphID === null) {
    return [{ label: `${char} (not in the font)`, glyphs: [] }];
  }
  const construction = font.math.variants.getVertGlyphConstruction(glyphID);
  const variants = construction?.mathGlyphVariantRecords ?? [];
  const parts = construction?.glyphAssembly?.partRecords ?? [];
  return [
    {
      label: `${char} variants` + (variants.length === 0 ? ' (none)' : ''),
      glyphs: variants.map((record) => font.getGlyph(record.variantGlyph)),
    },
    {
      label: `${char} parts` + (parts.length === 0 ? ' (none)' : ''),
      glyphs: parts.map((part) => font.getGlyph(part.glyphID)),
    },
  ];
};

describe('SVG snapshots of glyph specimens', () => {
  test('sample every glyph group', () => {
    const groups = new Set(SAMPLES.map((sample) => sample.group));
    expect([...groups]).toEqual(glyphGroups.map((group) => group.name));
  });

  test.each(FONTS)('$subset', async ({ subset }) => {
    // Loaded the way apps load them: every subset, combined.
    const font = combineFonts(
      Object.fromEntries(
        await Promise.all(
          glyphGroups.map(
            async (group) =>
              [group.name, await loadSubset(subset, `${group.name}.woff`)] as [
                string,
                Font,
              ],
          ),
        ),
      ),
    );
    const rows = [
      ...SAMPLES.map((sample) => sampleRow(font, sample)),
      ...CONSTRUCTIONS.flatMap((char) => constructionRows(font, char)),
    ];
    // Larger than in the other snapshots, since these files are big.
    const fontSize = font.head.unitsPerEm * 0.15;
    // An estimate of how wide sans-serif text is, in whole units so that
    // the glyphs' coordinates don't get longer.
    const labelWidth = (label: string): number =>
      Math.ceil(label.length * fontSize * 0.55);
    await expect(
      glyphRowsToSvg(rows, {
        labelWidth,
        fontSize,
        // GitHub draws an SVG in a diff at most 600 pixels wide, and the
        // box it draws in is about 285 pixels tall, so a specimen is drawn
        // largest at about 2:1. Three columns come closest.
        columns: 3,
        // 64 pixels per em.
        pixelsPerUnit: 64 / font.head.unitsPerEm,
      }),
    ).toMatchFileSnapshot(`__snapshots__/specimen-${subset}.svg`);
  });
});
